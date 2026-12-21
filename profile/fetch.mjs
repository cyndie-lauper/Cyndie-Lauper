import { mkdir, readFile, writeFile } from 'node:fs/promises';

const root = new URL('./', import.meta.url);
const config = JSON.parse(await readFile(new URL('config.json', root), 'utf8'));
const token = process.env.GITHUB_TOKEN;

if (!token) {
  console.log('fetch: GITHUB_TOKEN is not set, skipping. render.mjs will use sample data.');
  process.exit(0);
}

const LEVELS = { NONE: 0, FIRST_QUARTILE: 1, SECOND_QUARTILE: 2, THIRD_QUARTILE: 3, FOURTH_QUARTILE: 4 };

async function graphql(query, variables) {
  const res = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: {
      authorization: `bearer ${token}`,
      'content-type': 'application/json',
      'user-agent': `${config.username}-profile-cards`,
    },
    body: JSON.stringify({ query, variables }),
    signal: AbortSignal.timeout(30_000),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || body.errors) {
    throw new Error(`GitHub GraphQL ${res.status}: ${JSON.stringify(body.errors ?? body)}`);
  }
  return body.data;
}

const profile = await graphql(
  `query ($login: String!) {
    user(login: $login) {
      login name createdAt avatarUrl(size: 460)
      followers { totalCount }
      pullRequests { totalCount }
      issues { totalCount }
      repositories(ownerAffiliations: OWNER, privacy: PUBLIC) { totalCount }
      contributionsCollection {
        contributionYears
        contributionCalendar {
          totalContributions
          weeks { contributionDays { date contributionCount contributionLevel } }
        }
      }
    }
  }`,
  { login: config.username },
);
const user = profile.user;
if (!user) throw new Error(`GitHub user ${config.username} not found`);

const years = [...user.contributionsCollection.contributionYears].sort();
const yearFields = years
  .map(
    (y) => `y${y}: contributionsCollection(from: "${y}-01-01T00:00:00Z", to: "${y}-12-31T23:59:59Z") {
      totalCommitContributions
      contributionCalendar { totalContributions weeks { contributionDays { date contributionCount } } }
    }`,
  )
  .join('\n');
const history = (await graphql(`query ($login: String!) { user(login: $login) { ${yearFields} } }`, { login: config.username })).user;

const lastDate = user.contributionsCollection.contributionCalendar.weeks.at(-1).contributionDays.at(-1).date;
const dayMap = new Map();
let commits = 0;
let allTimeContributions = 0;
for (const y of years) {
  const c = history[`y${y}`];
  commits += c.totalCommitContributions;
  allTimeContributions += c.contributionCalendar.totalContributions;
  for (const w of c.contributionCalendar.weeks) {
    for (const d of w.contributionDays) {
      if (d.date.startsWith(String(y)) && d.date <= lastDate) dayMap.set(d.date, d.contributionCount);
    }
  }
}

const repos = [];
let after = null;
do {
  const page = await graphql(
    `query ($login: String!, $after: String) {
      user(login: $login) {
        repositories(first: 100, after: $after, ownerAffiliations: OWNER, privacy: PUBLIC) {
          pageInfo { hasNextPage endCursor }
          nodes {
            name isFork stargazerCount forkCount pushedAt
            primaryLanguage { name color }
            languages(first: 25, orderBy: { field: SIZE, direction: DESC }) { edges { size node { name color } } }
          }
        }
      }
    }`,
    { login: config.username, after },
  );
  const conn = page.user.repositories;
  repos.push(...conn.nodes);
  after = conn.pageInfo.hasNextPage ? conn.pageInfo.endCursor : null;
} while (after);

const own = repos.filter((r) => !r.isFork);
const langs = new Map();
for (const r of own) {
  for (const e of r.languages.edges) {
    const cur = langs.get(e.node.name) ?? { name: e.node.name, color: e.node.color, size: 0 };
    cur.size += e.size;
    langs.set(e.node.name, cur);
  }
}

const data = {
  fetchedAt: new Date().toISOString(),
  login: user.login,
  name: user.name,
  createdAt: user.createdAt,
  avatarUrl: user.avatarUrl,
  followers: user.followers.totalCount,
  totals: {
    commits,
    pullRequests: user.pullRequests.totalCount,
    issues: user.issues.totalCount,
    stars: own.reduce((s, r) => s + r.stargazerCount, 0),
    repos: user.repositories.totalCount,
    contributions: allTimeContributions,
  },
  languages: [...langs.values()].sort((a, b) => b.size - a.size),
  languageRepoCount: own.filter((r) => r.languages.edges.length).length,
  calendar: {
    total: user.contributionsCollection.contributionCalendar.totalContributions,
    weeks: user.contributionsCollection.contributionCalendar.weeks.map((w) =>
      w.contributionDays.map((d) => ({ date: d.date, count: d.contributionCount, level: LEVELS[d.contributionLevel] ?? 0 })),
    ),
  },
  days: [...dayMap.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([date, count]) => ({ date, count })),
  repos: repos.map((r) => ({ name: r.name, stars: r.stargazerCount, forks: r.forkCount, language: r.primaryLanguage?.name ?? null })),
};

const dataDir = new URL('data/', root);
await mkdir(dataDir, { recursive: true });
await writeFile(new URL('github.json', dataDir), JSON.stringify(data, null, 2) + '\n');

try {
  const res = await fetch(user.avatarUrl, { signal: AbortSignal.timeout(30_000) });
  if (res.ok) await writeFile(new URL('avatar', dataDir), Buffer.from(await res.arrayBuffer()));
} catch (err) {
  console.warn(`fetch: could not download avatar (${err.message}); render.mjs will try again.`);
}

console.log(
  `fetch: saved profile/data/github.json — ${data.totals.contributions} contributions, ${commits} commits, ` +
    `${data.totals.pullRequests} PRs, ${data.totals.issues} issues, ${data.totals.stars} stars, ${data.totals.repos} repos, ` +
    `${data.followers} followers, ${data.languages.length} languages.`,
);
