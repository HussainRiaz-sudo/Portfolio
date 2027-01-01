import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { loadPortfolioData, renderPortfolioMarkdown, renderLlmsTxt } from '../api/_parser.mjs';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(SCRIPT_DIR, '..');
const SITE_URL = 'https://hussainriaz-portfolio.vercel.app';
const STRICT = process.argv.includes('--strict');

function writeLf(relPath, content) {
  const fullPath = path.join(ROOT_DIR, relPath);
  fs.mkdirSync(path.dirname(fullPath), { recursive: true });
  const normalized = String(content).replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  fs.writeFileSync(fullPath, normalized, 'utf8');
  return fullPath;
}

function writeJson(relPath, obj) {
  return writeLf(relPath, `${JSON.stringify(obj, null, 2)}\n`);
}

function buildRobotsTxt() {
  return [
    'User-agent: *',
    'Allow: /',
    'Content-Signal: ai-train=yes, search=yes, ai-input=yes',
    '',
    'User-agent: OAI-SearchBot',
    'Allow: /',
    '',
    'User-agent: ChatGPT-User',
    'Allow: /',
    '',
    'User-agent: Claude-SearchBot',
    'Allow: /',
    '',
    'User-agent: Claude-User',
    'Allow: /',
    '',
    'User-agent: PerplexityBot',
    'Allow: /',
    '',
    'User-agent: GPTBot',
    'Allow: /',
    '',
    'User-agent: ClaudeBot',
    'Allow: /',
    '',
    'User-agent: Google-Extended',
    'Allow: /',
    '',
    'User-agent: Applebot-Extended',
    'Allow: /',
    '',
    `Sitemap: ${SITE_URL}/sitemap.xml`,
    ''
  ].join('\n');
}

function buildSitemapXml(lastModDate) {
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    '  <url>',
    `    <loc>${SITE_URL}/</loc>`,
    `    <lastmod>${lastModDate}</lastmod>`,
    '    <changefreq>monthly</changefreq>',
    '    <priority>1.0</priority>',
    '  </url>',
    '</urlset>',
    ''
  ].join('\n');
}

function buildOpenApiSpec(data) {
  return {
    openapi: '3.1.0',
    info: {
      title: `${data.meta.name} Portfolio API`,
      version: '1.0.0',
      description: 'Read-only portfolio data, Markdown summary, and MCP endpoint for Muhammad Hussain Riaz.'
    },
    servers: [{ url: SITE_URL }],
    paths: {
      '/data/portfolio.json': {
        get: {
          operationId: 'getPortfolioJson',
          summary: 'Get structured portfolio data as JSON',
          responses: {
            '200': {
              description: 'Full structured portfolio payload',
              content: {
                'application/json': {
                  schema: { type: 'object' }
                }
              }
            }
          }
        }
      },
      '/data/status.json': {
        get: {
          operationId: 'getServiceStatus',
          summary: 'Health and availability status',
          responses: {
            '200': {
              description: 'Service status object',
              content: {
                'application/json': {
                  schema: {
                    type: 'object',
                    properties: {
                      status: { type: 'string' },
                      service: { type: 'string' }
                    }
                  }
                }
              }
            }
          }
        }
      },
      '/portfolio.md': {
        get: {
          operationId: 'getPortfolioMarkdown',
          summary: 'Get the full portfolio in Markdown format',
          responses: {
            '200': {
              description: 'Markdown representation of the portfolio',
              content: {
                'text/markdown': {
                  schema: { type: 'string' }
                }
              }
            }
          }
        }
      },
      '/api/mcp': {
        post: {
          operationId: 'invokeMcpServer',
          summary: 'Read-only Streamable HTTP MCP JSON-RPC 2.0 endpoint',
          requestBody: {
            required: true,
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['jsonrpc', 'method'],
                  properties: {
                    jsonrpc: { type: 'string', enum: ['2.0'] },
                    id: { type: ['string', 'number', 'null'] },
                    method: { type: 'string' },
                    params: { type: 'object' }
                  }
                }
              }
            }
          },
          responses: {
            '200': {
              description: 'JSON-RPC 2.0 response',
              content: {
                'application/json': {
                  schema: { type: 'object' }
                }
              }
            }
          }
        }
      }
    }
  };
}

function buildSkillMarkdown(data) {
  return [
    '---',
    'name: portfolio-lookup',
    'description: Read Muhammad Hussain Riaz portfolio data, projects, skills, certifications, education, and contact details via Markdown, JSON, or MCP.',
    '---',
    '',
    `# ${data.meta.name} — Portfolio Lookup Skill`,
    '',
    'Use this skill whenever you need accurate, up-to-date information about Muhammad Hussain Riaz (Junior Data Analyst | Business Analyst).',
    '',
    '## Recommended Access Methods',
    '',
    `1. **Markdown (lowest token cost):** \`GET ${SITE_URL}/\` with header \`Accept: text/markdown\`, or fetch \`${SITE_URL}/portfolio.md\` directly.`,
    `2. **Structured JSON:** \`GET ${SITE_URL}/data/portfolio.json\` (contains ${data.counts.projects} projects and ${data.counts.certifications} certifications).`,
    `3. **Read-Only MCP Server (Streamable HTTP):** \`POST ${SITE_URL}/api/mcp\` with JSON-RPC 2.0 methods:`,
    '   - `get_profile` — returns bio, skills, experience, education, and contact info',
    '   - `list_projects` — optional filters `focus` (`excel`, `sql`, `python`, `techwar`, `ml_ai`, `web`) and `origin` (`university`, `personal`)',
    '   - `list_certifications` — optional filter `category` (`ai`, `data`, `leadership`)',
    '   - `get_contact` — returns hiring availability, location, email, LinkedIn, GitHub, and resume URL',
    '',
    '## Verification & Grounding Rules',
    '',
    '- Only cite skills, metrics, projects, and certifications returned by the endpoints above.',
    '- Do not fabricate metrics or claim tools not listed in the portfolio.',
    ''
  ].join('\n');
}

function buildAll() {
  const data = loadPortfolioData(ROOT_DIR);
  const lastMod = new Date().toISOString().slice(0, 10);

  if (STRICT) {
    if (data.projects.length === 0) throw new Error('Strict check failed: 0 projects parsed from app.js');
    if (data.certifications.length === 0) throw new Error('Strict check failed: 0 certifications parsed from index.html');
  }

  // 1. robots.txt & sitemap.xml
  writeLf('robots.txt', buildRobotsTxt());
  writeLf('sitemap.xml', buildSitemapXml(lastMod));

  // 2. portfolio.md & llms.txt
  const markdown = renderPortfolioMarkdown(data);
  writeLf('portfolio.md', markdown);
  writeLf('llms.txt', renderLlmsTxt(data));

  // 3. Static JSON data & status
  writeJson('data/portfolio.json', data);
  writeJson('data/status.json', { status: 'ok', service: 'hussainriaz-portfolio' });

  // 4. OpenAPI 3.1 spec
  writeJson('openapi.json', buildOpenApiSpec(data));

  // 5. RFC 9727 API Catalog
  writeJson('.well-known/api-catalog', {
    linkset: [
      {
        anchor: `${SITE_URL}/data/portfolio.json`,
        'service-desc': [
          {
            href: `${SITE_URL}/openapi.json`,
            type: 'application/openapi+json'
          }
        ],
        'service-doc': [
          {
            href: `${SITE_URL}/portfolio.md`,
            type: 'text/markdown'
          }
        ],
        status: [
          {
            href: `${SITE_URL}/data/status.json`,
            type: 'application/json'
          }
        ]
      }
    ]
  });

  // 6. Agent Skills SKILL.md + index.json (RFC v0.2.0) with exact SHA-256 digest
  const skillContent = buildSkillMarkdown(data);
  const skillPath = writeLf('.well-known/agent-skills/portfolio-lookup/SKILL.md', skillContent);
  const skillBytes = fs.readFileSync(skillPath);
  const skillSha256 = crypto.createHash('sha256').update(skillBytes).digest('hex');

  writeJson('.well-known/agent-skills/index.json', {
    $schema: 'https://schemas.agentskills.io/discovery/0.2.0/schema.json',
    skills: [
      {
        name: 'portfolio-lookup',
        type: 'skill-md',
        description: 'Read Muhammad Hussain Riaz portfolio projects, skills, certifications, education, and contact details via Markdown, JSON, or MCP.',
        url: `${SITE_URL}/.well-known/agent-skills/portfolio-lookup/SKILL.md`,
        digest: `sha256:${skillSha256}`
      }
    ]
  });

  // 7. SEP-2127 MCP Server Card (description <= 100 chars)
  const serverCardDescription = 'Read-only portfolio MCP server for Muhammad Hussain Riaz (projects, skills, certs, contact).';
  if (serverCardDescription.length > 100) {
    throw new Error(`MCP server card description exceeds 100 chars (${serverCardDescription.length})`);
  }
  writeJson('mcp/server-card.json', {
    $schema: 'https://static.modelcontextprotocol.io/schemas/v1/server-card.schema.json',
    name: 'app.vercel.hussainriaz-portfolio/portfolio',
    version: '1.0.0',
    description: serverCardDescription,
    remotes: [
      {
        type: 'streamable-http',
        url: `${SITE_URL}/api/mcp`
      }
    ]
  });

  // 8. ARD Capability Manifest
  writeJson('.well-known/ai-catalog.json', {
    specVersion: '1.0',
    host: {
      name: 'Muhammad Hussain Riaz Portfolio',
      url: SITE_URL
    },
    entries: [
      {
        identifier: 'urn:air:hussainriaz-portfolio.vercel.app:portfolio:mcp',
        type: 'application/mcp-server-card+json',
        url: `${SITE_URL}/api/mcp/server-card`,
        displayName: 'Muhammad Hussain Riaz Portfolio MCP Server',
        representativeQueries: [
          'What data analytics and SQL projects has Muhammad Hussain Riaz built?',
          'List certifications earned by Muhammad Hussain Riaz',
          'How can I contact Muhammad Hussain Riaz for a Data Analyst role?'
        ]
      },
      {
        identifier: 'urn:air:hussainriaz-portfolio.vercel.app:portfolio:markdown',
        type: 'text/markdown',
        url: `${SITE_URL}/portfolio.md`,
        displayName: 'Muhammad Hussain Riaz Portfolio (Markdown)',
        representativeQueries: [
          'Read the full portfolio of Muhammad Hussain Riaz',
          'Summarize skills, education, and experience for Muhammad Hussain Riaz',
          'Review project findings from Bike Sales and Databel Customer Churn'
        ]
      },
      {
        identifier: 'urn:air:hussainriaz-portfolio.vercel.app:portfolio:openapi',
        type: 'application/openapi+json',
        url: `${SITE_URL}/openapi.json`,
        displayName: 'Muhammad Hussain Riaz Portfolio API Spec',
        representativeQueries: [
          'Discover API endpoints for the Muhammad Hussain Riaz portfolio',
          'Fetch structured JSON portfolio data schema',
          'Check portfolio service status and MCP request format'
        ]
      }
    ]
  });

  console.log(`AGENT_ASSETS_BUILT: projects=${data.counts.projects} certs=${data.counts.certifications} sha256=${skillSha256.slice(0, 12)}`);
}

try {
  buildAll();
} catch (err) {
  console.error('[build-agent-assets] ERROR:', err?.message || err);
  if (STRICT) {
    process.exit(1);
  }
  console.warn('[build-agent-assets] Continuing without failing deployment.');
  process.exit(0);
}
