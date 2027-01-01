import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const SITE_URL = 'https://hussainriaz-portfolio.vercel.app';
const MODULE_DIR = path.dirname(fileURLToPath(import.meta.url));
const FALLBACK_ROOT = path.resolve(MODULE_DIR, '..');

function decodeHtmlEntities(input) {
  if (!input) return '';
  return String(input)
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&#(\d+);/g, (_, code) => {
      const n = Number.parseInt(code, 10);
      return Number.isFinite(n) ? String.fromCodePoint(n) : _;
    })
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const n = Number.parseInt(hex, 16);
      return Number.isFinite(n) ? String.fromCodePoint(n) : _;
    });
}

function stripTags(html) {
  if (!html) return '';
  const withoutComments = String(html).replace(/<!--[\s\S]*?-->/g, ' ');
  const withoutScripts = withoutComments.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ');
  const text = withoutScripts.replace(/<[^>]+>/g, ' ');
  return decodeHtmlEntities(text).replace(/\s+/g, ' ').trim();
}

function safeSection(fn, fallback) {
  try {
    return fn();
  } catch (err) {
    console.error('[portfolio-parser] section parse fallback:', err?.message || err);
    return fallback;
  }
}

function extractSectionHtml(html, sectionId) {
  const re = new RegExp(`<section\\b[^>]*id=["']${sectionId}["'][^>]*>([\\s\\S]*?)<\\/section>`, 'i');
  const match = html.match(re);
  return match ? match[1] : '';
}

function extractDivBlocksByClass(containerHtml, className) {
  const blocks = [];
  if (!containerHtml) return blocks;
  const openRe = new RegExp(`<div\\b[^>]*class=["'][^"']*\\b${className}\\b[^"']*["'][^>]*>`, 'gi');
  let match;
  while ((match = openRe.exec(containerHtml)) !== null) {
    const startIdx = match.index;
    const tagEndIdx = openRe.lastIndex;
    let depth = 1;
    let pos = tagEndIdx;
    const divTagRe = /<\/?div\b[^>]*>/gi;
    divTagRe.lastIndex = pos;
    let tagMatch;
    while ((tagMatch = divTagRe.exec(containerHtml)) !== null) {
      if (tagMatch[0].startsWith('</')) {
        depth -= 1;
      } else if (!tagMatch[0].endsWith('/>')) {
        depth += 1;
      }
      if (depth === 0) {
        blocks.push({
          full: containerHtml.slice(startIdx, divTagRe.lastIndex),
          inner: containerHtml.slice(tagEndIdx, tagMatch.index),
          openTag: match[0]
        });
        openRe.lastIndex = divTagRe.lastIndex;
        break;
      }
    }
  }
  return blocks;
}

function extractBalancedArrayLiteral(source, declarationRegex) {
  const match = source.match(declarationRegex);
  if (!match) return null;
  const startBracket = source.indexOf('[', match.index + match[0].length - 1);
  if (startBracket === -1) return null;

  let depth = 0;
  let inSingle = false;
  let inDouble = false;
  let inTemplate = false;
  let inLineComment = false;
  let inBlockComment = false;
  let escaped = false;

  for (let i = startBracket; i < source.length; i += 1) {
    const ch = source[i];
    const next = source[i + 1];

    if (inLineComment) {
      if (ch === '\n') inLineComment = false;
      continue;
    }
    if (inBlockComment) {
      if (ch === '*' && next === '/') {
        inBlockComment = false;
        i += 1;
      }
      continue;
    }
    if (escaped) {
      escaped = false;
      continue;
    }
    if (inSingle) {
      if (ch === '\\') escaped = true;
      else if (ch === "'") inSingle = false;
      continue;
    }
    if (inDouble) {
      if (ch === '\\') escaped = true;
      else if (ch === '"') inDouble = false;
      continue;
    }
    if (inTemplate) {
      if (ch === '\\') escaped = true;
      else if (ch === '`') inTemplate = false;
      continue;
    }

    if (ch === '/' && next === '/') {
      inLineComment = true;
      i += 1;
      continue;
    }
    if (ch === '/' && next === '*') {
      inBlockComment = true;
      i += 1;
      continue;
    }
    if (ch === "'") {
      inSingle = true;
      continue;
    }
    if (ch === '"') {
      inDouble = true;
      continue;
    }
    if (ch === '`') {
      inTemplate = true;
      continue;
    }

    if (ch === '[') depth += 1;
    else if (ch === ']') {
      depth -= 1;
      if (depth === 0) {
        return source.slice(startBracket, i + 1);
      }
    }
  }
  return null;
}

function readSourceFile(filename, rootDir) {
  const candidates = [];
  if (rootDir) candidates.push(path.join(rootDir, filename));
  candidates.push(path.join(process.cwd(), filename));
  candidates.push(path.join(FALLBACK_ROOT, filename));

  for (const filePath of candidates) {
    if (fs.existsSync(filePath)) {
      return fs.readFileSync(filePath, 'utf8');
    }
  }
  throw new Error(`Unable to locate ${filename} in ${candidates.join(', ')}`);
}

function parseArrayFromJs(jsSource, declarationRegex) {
  const slice = extractBalancedArrayLiteral(jsSource, declarationRegex);
  if (!slice) return [];
  const result = vm.runInNewContext(`(${slice})`, {}, { timeout: 100 });
  return Array.isArray(result) ? result : [];
}

function toAbsoluteUrl(relativeOrAbsolute) {
  if (!relativeOrAbsolute) return null;
  if (/^https?:\/\//i.test(relativeOrAbsolute) || /^mailto:/i.test(relativeOrAbsolute)) {
    return relativeOrAbsolute;
  }
  const clean = relativeOrAbsolute.replace(/^\/+/, '');
  return `${SITE_URL}/${clean}`;
}

export function loadPortfolioData(rootDir) {
  let html = '';
  let js = '';
  try {
    html = readSourceFile('index.html', rootDir);
  } catch (err) {
    console.error('[portfolio-parser] index.html read failed:', err?.message || err);
  }
  try {
    js = readSourceFile('app.js', rootDir);
  } catch (err) {
    console.error('[portfolio-parser] app.js read failed:', err?.message || err);
  }

  const meta = safeSection(() => {
    const titleMatch = html.match(/<title>([\s\S]*?)<\/title>/i);
    const descMatch = html.match(/<meta\s+name=["']description["']\s+content=["']([\s\S]*?)["'][^>]*>/i);
    const resumeMatch = html.match(/href=["'](assets\/[^"']+\.pdf)["']/i);
    const resumeHref = resumeMatch ? resumeMatch[1] : null;
    const resumePath = resumeHref ? `/${resumeHref.replace(/^\/+/, '')}` : null;
    return {
      name: 'Muhammad Hussain Riaz',
      nameUrdu: 'محمد حسین ریاض',
      title: titleMatch ? stripTags(titleMatch[1]) : 'Muhammad Hussain Riaz — Junior Data Analyst | Business Analyst',
      description: descMatch ? decodeHtmlEntities(descMatch[1]).trim() : '',
      siteUrl: SITE_URL,
      resumePath,
      resumeUrl: resumePath ? `${SITE_URL}${resumePath}` : null
    };
  }, {
    name: 'Muhammad Hussain Riaz',
    nameUrdu: 'محمد حسین ریاض',
    title: 'Muhammad Hussain Riaz — Junior Data Analyst | Business Analyst',
    description: '',
    siteUrl: SITE_URL,
    resumePath: null,
    resumeUrl: null
  });

  const hero = safeSection(() => {
    const statusMatch = html.match(/<div\s+class=["']status-pill["'][^>]*>([\s\S]*?)<\/div>/i);
    const taglineMatch = html.match(/<p\s+class=["']hero-tagline["'][^>]*>([\s\S]*?)<\/p>/i);
    const subTextMatch = html.match(/<p\s+class=["']hero-sub-text["'][^>]*>([\s\S]*?)<\/p>/i);
    const badgeBlocks = extractDivBlocksByClass(html, 'hero-achievement-badge');
    const specializations = safeSection(() => parseArrayFromJs(js, /const\s+roles\s*=/), []);
    return {
      statusPill: statusMatch ? stripTags(statusMatch[1]) : '',
      specializations: specializations.map((s) => String(s)),
      tagline: taglineMatch ? stripTags(taglineMatch[1]) : '',
      subText: subTextMatch ? stripTags(subTextMatch[1]) : '',
      achievements: badgeBlocks.map((b) => stripTags(b.inner)).filter(Boolean)
    };
  }, { statusPill: '', specializations: [], tagline: '', subText: '', achievements: [] });

  const about = safeSection(() => {
    const section = extractSectionHtml(html, 'about');
    const card = extractDivBlocksByClass(section, 'about-card')[0];
    let bio = '';
    let quote = '';
    if (card) {
      const pMatch = card.inner.match(/<p\b[^>]*>([\s\S]*?)<\/p>/i);
      bio = pMatch ? stripTags(pMatch[1]) : '';
      const qMatch = card.inner.match(/<div\s+class=["']quote-banner["'][^>]*>([\s\S]*?)<\/div>/i);
      quote = qMatch ? stripTags(qMatch[1]) : '';
    }
    const pillars = extractDivBlocksByClass(section, 'mindset-item').map((b) => {
      const h4 = b.inner.match(/<h4\b[^>]*>([\s\S]*?)<\/h4>/i);
      const p = b.inner.match(/<p\b[^>]*>([\s\S]*?)<\/p>/i);
      return {
        title: h4 ? stripTags(h4[1]) : '',
        description: p ? stripTags(p[1]) : ''
      };
    }).filter((item) => item.title || item.description);
    return { bio, quote, mindsetPillars: pillars };
  }, { bio: '', quote: '', mindsetPillars: [] });

  const skills = safeSection(() => {
    const section = extractSectionHtml(html, 'skills');
    return extractDivBlocksByClass(section, 'skills-category-card').map((card) => {
      const titleMatch = card.inner.match(/<div\s+class=["']skills-category-title["'][^>]*>([\s\S]*?)<\/div>/i);
      const pills = [...card.inner.matchAll(/<span\s+class=["']skill-pill["'][^>]*>([\s\S]*?)<\/span>/gi)]
        .map((m) => stripTags(m[1]))
        .filter(Boolean);
      return {
        category: titleMatch ? stripTags(titleMatch[1]) : '',
        items: pills
      };
    }).filter((c) => c.category && c.items.length);
  }, []);

  const experience = safeSection(() => {
    const section = extractSectionHtml(html, 'experience');
    return extractDivBlocksByClass(section, 'education-card').map((card) => {
      const h3 = card.inner.match(/<h3\b[^>]*>([\s\S]*?)<\/h3>/i);
      const org = card.inner.match(/<p\b[^>]*>([\s\S]*?)<\/p>/i);
      const badge = card.inner.match(/<span\s+class=["']badge-tag["'][^>]*>([\s\S]*?)<\/span>/i);
      const bullets = [...card.inner.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/gi)]
        .map((m) => stripTags(m[1]))
        .filter(Boolean);
      return {
        role: h3 ? stripTags(h3[1]) : '',
        organization: org ? stripTags(org[1]) : '',
        duration: badge ? stripTags(badge[1]) : '',
        bullets
      };
    }).filter((e) => e.role);
  }, []);

  const projects = safeSection(() => {
    const raw = parseArrayFromJs(js, /const\s+projectsData\s*=/);
    return raw.map((p) => ({
      id: p.id ? String(p.id) : '',
      title: p.title ? String(p.title) : '',
      date: p.date ? String(p.date) : '',
      association: p.association ? String(p.association) : '',
      origin: p.origin ? String(p.origin) : '',
      focus: Array.isArray(p.focus) ? p.focus.map(String) : [],
      badge: p.badge ? String(p.badge) : '',
      tech: Array.isArray(p.tech) ? p.tech.map(String) : [],
      hasRepoLink: Boolean(p.hasRepoLink && p.repoLink),
      repoLink: p.hasRepoLink && p.repoLink ? String(p.repoLink) : null,
      image: p.image ? toAbsoluteUrl(String(p.image)) : null,
      images: Array.isArray(p.images) ? p.images.map((img) => toAbsoluteUrl(String(img))) : [],
      description: p.description ? String(p.description).trim() : ''
    }));
  }, []);

  const education = safeSection(() => {
    const section = extractSectionHtml(html, 'education');
    return extractDivBlocksByClass(section, 'education-card').map((card) => {
      const h3 = card.inner.match(/<h3\b[^>]*>([\s\S]*?)<\/h3>/i);
      const pMatches = [...card.inner.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)].map((m) => stripTags(m[1]));
      const badges = [...card.inner.matchAll(/<span\s+class=["']badge-tag["'][^>]*>([\s\S]*?)<\/span>/gi)]
        .map((m) => stripTags(m[1]))
        .filter(Boolean);
      return {
        degree: h3 ? stripTags(h3[1]) : '',
        institution: pMatches[0] || '',
        duration: badges[0] || '',
        grade: badges[1] || '',
        summary: pMatches[1] || ''
      };
    }).filter((e) => e.degree);
  }, []);

  const certifications = safeSection(() => {
    const section = extractSectionHtml(html, 'certifications');
    return extractDivBlocksByClass(section, 'cert-card').map((card) => {
      const catMatch = card.openTag.match(/data-cert-category=["']([^"']+)["']/i);
      const h3 = card.inner.match(/<h3\b[^>]*>([\s\S]*?)<\/h3>/i);
      const badges = [...card.inner.matchAll(/<span\s+class=["']badge-tag["'][^>]*>([\s\S]*?)<\/span>/gi)]
        .map((m) => stripTags(m[1]))
        .filter(Boolean);
      const issuerMatch = card.inner.match(/<p\s+style=["'][^"']*--accent-gold[^"']*["'][^>]*>([\s\S]*?)<\/p>/i);
      const descMatch = card.inner.match(/<p\s+style=["'][^"']*--text-muted[^"']*["'][^>]*>([\s\S]*?)<\/p>/i);
      const imgMatch = card.inner.match(/<img\b[^>]*src=["']([^"']+)["']/i);
      const verifyMatch = card.inner.match(/<a\b[^>]*href=["']([^"']+)["'][^>]*>[\s\S]*?Verify\s+Credential/i);
      return {
        title: h3 ? stripTags(h3[1]) : '',
        category: catMatch ? catMatch[1] : 'other',
        badge: badges[0] || '',
        issuerAndDate: issuerMatch ? stripTags(issuerMatch[1]) : '',
        description: descMatch ? stripTags(descMatch[1]) : '',
        image: imgMatch ? toAbsoluteUrl(imgMatch[1]) : null,
        verifyUrl: verifyMatch ? verifyMatch[1] : null,
        statusBadge: badges[1] || null
      };
    }).filter((c) => c.title);
  }, []);

  const contact = safeSection(() => {
    const section = extractSectionHtml(html, 'contact');
    const availMatch = section.match(/<p\b[^>]*>([\s\S]*?)<\/p>/i);
    const linkedinMatch = section.match(/<a\b[^>]*href=["'](https?:\/\/[^"']*linkedin\.com[^"']*)["']/i);
    const githubMatch = section.match(/<a\b[^>]*href=["'](https?:\/\/[^"']*github\.com[^"']*)["']/i);
    const emailMatch = section.match(/<a\b[^>]*href=["']mailto:([^"']+)["']/i);
    return {
      availability: availMatch ? stripTags(availMatch[1]) : '',
      linkedin: linkedinMatch ? linkedinMatch[1] : null,
      github: githubMatch ? githubMatch[1] : null,
      email: emailMatch ? emailMatch[1] : null
    };
  }, { availability: '', linkedin: null, github: null, email: null });

  const certByCategory = {};
  for (const cert of certifications) {
    certByCategory[cert.category] = (certByCategory[cert.category] || 0) + 1;
  }

  return {
    generatedAt: new Date().toISOString(),
    counts: {
      projects: projects.length,
      universityProjects: projects.filter((p) => p.origin === 'university').length,
      personalProjects: projects.filter((p) => p.origin === 'personal').length,
      certifications: certifications.length,
      certificationsByCategory: certByCategory
    },
    meta,
    hero,
    about,
    skills,
    experience,
    projects,
    education,
    certifications,
    contact
  };
}

export function renderPortfolioMarkdown(data) {
  const lines = [];
  lines.push(`# ${data.meta.title}`);
  lines.push('');
  if (data.meta.description) {
    lines.push(`> ${data.meta.description}`);
    lines.push('');
  }
  lines.push(`- **Name:** ${data.meta.name} (${data.meta.nameUrdu})`);
  lines.push(`- **Live Portfolio:** ${data.meta.siteUrl}/`);
  if (data.meta.resumeUrl) lines.push(`- **Resume PDF:** ${data.meta.resumeUrl}`);
  if (data.contact.linkedin) lines.push(`- **LinkedIn:** ${data.contact.linkedin}`);
  if (data.contact.github) lines.push(`- **GitHub:** ${data.contact.github}`);
  if (data.contact.email) lines.push(`- **Email:** mailto:${data.contact.email}`);
  lines.push('');

  lines.push('## Overview');
  lines.push('');
  if (data.hero.statusPill) lines.push(`- **Status:** ${data.hero.statusPill}`);
  if (data.hero.specializations.length) {
    lines.push(`- **Specializing in:** ${data.hero.specializations.join(' | ')}`);
  }
  if (data.hero.tagline) lines.push(`- **Summary:** ${data.hero.tagline}`);
  if (data.hero.subText) lines.push(`- **Approach:** ${data.hero.subText}`);
  if (data.hero.achievements.length) {
    lines.push('- **Highlights:**');
    for (const a of data.hero.achievements) lines.push(`  - ${a}`);
  }
  lines.push('');

  if (data.about.bio || data.about.quote || data.about.mindsetPillars.length) {
    lines.push('## About');
    lines.push('');
    if (data.about.bio) {
      lines.push(data.about.bio);
      lines.push('');
    }
    if (data.about.quote) {
      lines.push(`> ${data.about.quote}`);
      lines.push('');
    }
    if (data.about.mindsetPillars.length) {
      lines.push('### Core Mindset Pillars');
      lines.push('');
      for (const pillar of data.about.mindsetPillars) {
        lines.push(`- **${pillar.title}:** ${pillar.description}`);
      }
      lines.push('');
    }
  }

  if (data.skills.length) {
    lines.push('## Technical Skills');
    lines.push('');
    for (const group of data.skills) {
      lines.push(`- **${group.category}:** ${group.items.join(', ')}`);
    }
    lines.push('');
  }

  if (data.experience.length) {
    lines.push('## Experience');
    lines.push('');
    for (const exp of data.experience) {
      lines.push(`### ${exp.role} — ${exp.organization}`);
      if (exp.duration) lines.push(`*${exp.duration}*`);
      lines.push('');
      for (const b of exp.bullets) lines.push(`- ${b}`);
      lines.push('');
    }
  }

  if (data.projects.length) {
    lines.push(`## Projects (${data.counts.projects})`);
    lines.push('');
    lines.push(`- University Projects: ${data.counts.universityProjects}`);
    lines.push(`- Personal Projects: ${data.counts.personalProjects}`);
    lines.push('');
    data.projects.forEach((p, idx) => {
      lines.push(`### ${idx + 1}. ${p.title}`);
      const metaBits = [p.date, p.association, p.badge].filter(Boolean).join(' | ');
      if (metaBits) lines.push(`*${metaBits}*`);
      lines.push('');
      if (p.focus.length) lines.push(`- **Focus:** ${p.focus.join(', ')}`);
      if (p.tech.length) lines.push(`- **Tech:** ${p.tech.join(', ')}`);
      if (p.hasRepoLink && p.repoLink) {
        lines.push(`- **Repository:** ${p.repoLink}`);
      } else {
        lines.push('- **Repository:** Code on Request');
      }
      lines.push('');
      if (p.description) {
        lines.push(p.description);
        lines.push('');
      }
    });
  }

  if (data.education.length) {
    lines.push('## Education');
    lines.push('');
    for (const edu of data.education) {
      lines.push(`### ${edu.degree}`);
      const bits = [edu.institution, edu.duration, edu.grade].filter(Boolean).join(' | ');
      if (bits) lines.push(`*${bits}*`);
      lines.push('');
      if (edu.summary) {
        lines.push(edu.summary);
        lines.push('');
      }
    }
  }

  if (data.certifications.length) {
    lines.push(`## Certifications (${data.counts.certifications})`);
    lines.push('');
    data.certifications.forEach((c, idx) => {
      lines.push(`### ${idx + 1}. ${c.title}`);
      const bits = [c.issuerAndDate, c.category ? `Category: ${c.category}` : '', c.statusBadge].filter(Boolean).join(' | ');
      if (bits) lines.push(`*${bits}*`);
      lines.push('');
      if (c.description) lines.push(c.description);
      if (c.verifyUrl) lines.push(`- **Verify:** ${c.verifyUrl}`);
      lines.push('');
    });
  }

  lines.push('## Contact');
  lines.push('');
  if (data.contact.availability) {
    lines.push(data.contact.availability);
    lines.push('');
  }
  if (data.contact.linkedin) lines.push(`- **LinkedIn:** ${data.contact.linkedin}`);
  if (data.contact.github) lines.push(`- **GitHub:** ${data.contact.github}`);
  if (data.contact.email) lines.push(`- **Email:** mailto:${data.contact.email}`);
  lines.push('');

  lines.push('## Machine-Readable Resources');
  lines.push('');
  lines.push(`- [Full Markdown Portfolio](${data.meta.siteUrl}/portfolio.md)`);
  lines.push(`- [Structured JSON Portfolio](${data.meta.siteUrl}/data/portfolio.json)`);
  lines.push(`- [OpenAPI 3.1 Specification](${data.meta.siteUrl}/openapi.json)`);
  lines.push(`- [API Catalog (RFC 9727)](${data.meta.siteUrl}/.well-known/api-catalog)`);
  lines.push(`- [ARD AI Catalog](${data.meta.siteUrl}/.well-known/ai-catalog.json)`);
  lines.push(`- [Agent Skills Index](${data.meta.siteUrl}/.well-known/agent-skills/index.json)`);
  lines.push(`- [MCP Server Card](${data.meta.siteUrl}/api/mcp/server-card)`);
  lines.push(`- [Read-Only MCP Endpoint](${data.meta.siteUrl}/api/mcp)`);
  lines.push('');

  return lines.join('\n').replace(/\r\n/g, '\n');
}

export function renderLlmsTxt(data) {
  const lines = [];
  lines.push(`# ${data.meta.name}`);
  lines.push('');
  lines.push(`> ${data.meta.description || `${data.meta.title}.`}`);
  lines.push('');
  lines.push(`Status: ${data.hero.statusPill || 'Open to Work'}`);
  if (data.contact.availability) lines.push(data.contact.availability);
  lines.push('');
  lines.push('## Primary Content');
  lines.push('');
  lines.push(`- [Full Portfolio (Markdown)](${data.meta.siteUrl}/portfolio.md): Complete profile, ${data.counts.projects} projects, skills, experience, education, and ${data.counts.certifications} certifications.`);
  lines.push(`- [Structured Portfolio Data (JSON)](${data.meta.siteUrl}/data/portfolio.json): Machine-readable JSON generated from index.html and app.js.`);
  if (data.meta.resumeUrl) {
    lines.push(`- [Resume (PDF)](${data.meta.resumeUrl}): Current resume download.`);
  }
  lines.push('');
  lines.push('## Agent & API Discovery');
  lines.push('');
  lines.push(`- [ARD AI Catalog](${data.meta.siteUrl}/.well-known/ai-catalog.json): Capability manifest for AI registries.`);
  lines.push(`- [API Catalog (RFC 9727)](${data.meta.siteUrl}/.well-known/api-catalog): Linkset referencing OpenAPI, Markdown docs, and status.`);
  lines.push(`- [Agent Skills Index](${data.meta.siteUrl}/.well-known/agent-skills/index.json): Discoverable SKILL.md with SHA-256 digest.`);
  lines.push(`- [MCP Server Card](${data.meta.siteUrl}/api/mcp/server-card): SEP-2127 server card for read-only MCP endpoint.`);
  lines.push(`- [OpenAPI Specification](${data.meta.siteUrl}/openapi.json): OpenAPI 3.1 schema for portfolio endpoints.`);
  lines.push(`- [MCP Endpoint](${data.meta.siteUrl}/api/mcp): Streamable HTTP JSON-RPC 2.0 read-only MCP server.`);
  lines.push('');
  lines.push('## Contact');
  lines.push('');
  if (data.contact.linkedin) lines.push(`- [LinkedIn](${data.contact.linkedin})`);
  if (data.contact.github) lines.push(`- [GitHub](${data.contact.github})`);
  if (data.contact.email) lines.push(`- [Email](mailto:${data.contact.email})`);
  lines.push('');
  return lines.join('\n').replace(/\r\n/g, '\n');
}
