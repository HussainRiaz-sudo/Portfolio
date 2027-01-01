import { loadPortfolioData } from './_parser.mjs';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Accept, Mcp-Session-Id'
};

const SUPPORTED_PROTOCOL_VERSIONS = new Set(['2025-03-26', '2024-11-05']);
const DEFAULT_PROTOCOL_VERSION = '2025-03-26';

const TOOLS = [
  {
    name: 'get_profile',
    description: 'Get Muhammad Hussain Riaz profile summary, hero highlights, about bio, skills, experience, education, and contact info.',
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false
    },
    annotations: { readOnlyHint: true }
  },
  {
    name: 'list_projects',
    description: 'List portfolio projects with optional filters by focus area and origin.',
    inputSchema: {
      type: 'object',
      properties: {
        focus: {
          type: 'string',
          description: 'Optional focus filter: excel, sql, python, techwar, ml_ai, web, or all.'
        },
        origin: {
          type: 'string',
          description: 'Optional origin filter: university, personal, or all.'
        }
      },
      additionalProperties: false
    },
    annotations: { readOnlyHint: true }
  },
  {
    name: 'list_certifications',
    description: 'List verified certifications with optional filter by category.',
    inputSchema: {
      type: 'object',
      properties: {
        category: {
          type: 'string',
          description: 'Optional category filter: ai, data, leadership, or all.'
        }
      },
      additionalProperties: false
    },
    annotations: { readOnlyHint: true }
  },
  {
    name: 'get_contact',
    description: 'Get hiring availability, location, email, LinkedIn, GitHub, and resume PDF URL.',
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false
    },
    annotations: { readOnlyHint: true }
  }
];

function jsonResponse(payload, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...CORS_HEADERS,
      ...extraHeaders
    }
  });
}

function executeTool(name, args = {}) {
  const data = loadPortfolioData();

  if (name === 'get_profile') {
    return {
      meta: data.meta,
      hero: data.hero,
      about: data.about,
      skills: data.skills,
      experience: data.experience,
      education: data.education,
      counts: data.counts,
      contact: data.contact
    };
  }

  if (name === 'list_projects') {
    const focus = typeof args.focus === 'string' ? args.focus.trim().toLowerCase() : 'all';
    const origin = typeof args.origin === 'string' ? args.origin.trim().toLowerCase() : 'all';

    const projects = data.projects.filter((proj) => {
      const matchFocus = !focus || focus === 'all' || proj.focus.some((f) => f.toLowerCase() === focus);
      const matchOrigin = !origin || origin === 'all' || proj.origin.toLowerCase() === origin;
      return matchFocus && matchOrigin;
    });

    return {
      count: projects.length,
      filters: { focus, origin },
      projects
    };
  }

  if (name === 'list_certifications') {
    const category = typeof args.category === 'string' ? args.category.trim().toLowerCase() : 'all';

    const certifications = data.certifications.filter((cert) => {
      if (!category || category === 'all') return true;
      if (category === 'other' || category === 'others' || category === 'leadership') {
        return ['leadership', 'other', 'others'].includes(cert.category.toLowerCase());
      }
      return cert.category.toLowerCase() === category;
    });

    return {
      count: certifications.length,
      filters: { category },
      certifications
    };
  }

  if (name === 'get_contact') {
    return {
      name: data.meta.name,
      status: data.hero.statusPill,
      ...data.contact,
      portfolioUrl: `${data.meta.siteUrl}/`,
      resumeUrl: data.meta.resumeUrl
    };
  }

  return null;
}

export async function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}

export async function GET() {
  return jsonResponse({
    name: 'hussainriaz-portfolio',
    version: '1.0.0',
    transport: 'streamable-http',
    serverCard: 'https://hussainriaz-portfolio.vercel.app/api/mcp/server-card',
    description: 'Read-only MCP server exposing Muhammad Hussain Riaz portfolio data. Send JSON-RPC 2.0 requests via HTTP POST.',
    tools: TOOLS.map((t) => t.name)
  });
}

export async function POST(request) {
  let body;
  try {
    body = await request.json();
  } catch (err) {
    console.error('[api/mcp] Invalid JSON body:', err?.message || err);
    return jsonResponse({
      jsonrpc: '2.0',
      id: null,
      error: { code: -32700, message: 'Parse error: invalid JSON' }
    }, 400);
  }

  if (!body || typeof body !== 'object' || body.jsonrpc !== '2.0' || typeof body.method !== 'string') {
    return jsonResponse({
      jsonrpc: '2.0',
      id: body?.id ?? null,
      error: { code: -32600, message: 'Invalid Request: expected JSON-RPC 2.0 object with method' }
    }, 400);
  }

  const { id, method, params } = body;

  if (method === 'notifications/initialized' || (method.startsWith('notifications/') && id === undefined)) {
    return new Response(null, { status: 202, headers: CORS_HEADERS });
  }

  try {
    if (method === 'initialize') {
      const requestedVersion = params?.protocolVersion;
      const protocolVersion = SUPPORTED_PROTOCOL_VERSIONS.has(requestedVersion)
        ? requestedVersion
        : DEFAULT_PROTOCOL_VERSION;
      return jsonResponse({
        jsonrpc: '2.0',
        id: id ?? null,
        result: {
          protocolVersion,
          capabilities: { tools: {} },
          serverInfo: {
            name: 'hussainriaz-portfolio',
            version: '1.0.0'
          }
        }
      });
    }

    if (method === 'ping') {
      return jsonResponse({ jsonrpc: '2.0', id: id ?? null, result: {} });
    }

    if (method === 'tools/list') {
      return jsonResponse({
        jsonrpc: '2.0',
        id: id ?? null,
        result: { tools: TOOLS }
      });
    }

    if (method === 'tools/call') {
      const toolName = params?.name;
      const toolArgs = params?.arguments && typeof params.arguments === 'object' ? params.arguments : {};
      if (typeof toolName !== 'string') {
        return jsonResponse({
          jsonrpc: '2.0',
          id: id ?? null,
          error: { code: -32602, message: 'Invalid params: missing tool name' }
        }, 400);
      }

      const result = executeTool(toolName, toolArgs);
      if (result === null) {
        return jsonResponse({
          jsonrpc: '2.0',
          id: id ?? null,
          error: { code: -32602, message: `Unknown tool: ${toolName}` }
        }, 400);
      }

      return jsonResponse({
        jsonrpc: '2.0',
        id: id ?? null,
        result: {
          content: [
            {
              type: 'text',
              text: JSON.stringify(result, null, 2)
            }
          ]
        }
      });
    }

    return jsonResponse({
      jsonrpc: '2.0',
      id: id ?? null,
      error: { code: -32601, message: `Method not found: ${method}` }
    }, 404);
  } catch (err) {
    console.error('[api/mcp] Unhandled error handling method', method, err);
    return jsonResponse({
      jsonrpc: '2.0',
      id: id ?? null,
      error: { code: -32603, message: 'Internal error' }
    }, 500);
  }
}
