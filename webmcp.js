/* ==========================================================================
   Isolated WebMCP Tool Registration (Read-Only)
   Silent no-op on browsers that do not expose WebMCP APIs.
   ========================================================================== */
(function () {
  'use strict';

  try {
    function getLiveProjects() {
      return (typeof projectsData !== 'undefined' && Array.isArray(projectsData))
        ? projectsData
        : [];
    }

    function clickChip(selector) {
      var el = document.querySelector(selector);
      if (el && typeof el.click === 'function') el.click();
    }

    function readCertificationsFromDom(categoryFilter) {
      var norm = (categoryFilter || 'all').toLowerCase();
      var cards = Array.from(document.querySelectorAll('.cert-card'));
      return cards
        .filter(function (card) {
          var cardCat = (card.getAttribute('data-cert-category') || '').toLowerCase();
          if (norm === 'all') return true;
          if (norm === 'leadership' || norm === 'other' || norm === 'others') {
            return cardCat === 'leadership' || cardCat === 'other' || cardCat === 'others';
          }
          return cardCat === norm;
        })
        .map(function (card) {
          var titleEl = card.querySelector('h3');
          var goldEl = card.querySelector('p[style*="--accent-gold"]');
          var descEl = card.querySelector('p[style*="--text-muted"]');
          var linkEl = card.querySelector('a[href^="http"]');
          return {
            title: titleEl ? titleEl.textContent.trim() : '',
            category: card.getAttribute('data-cert-category') || '',
            issuerAndDate: goldEl ? goldEl.textContent.trim() : '',
            description: descEl ? descEl.textContent.trim() : '',
            verifyUrl: linkEl ? linkEl.getAttribute('href') : null
          };
        });
    }

    var toolDefs = [
      {
        name: 'filter_projects',
        title: 'Filter Portfolio Projects',
        description: 'Filter portfolio projects on the page by focus area and/or origin and return matching project summaries.',
        inputSchema: {
          type: 'object',
          properties: {
            focus: {
              type: 'string',
              enum: ['all', 'excel', 'sql', 'python', 'techwar', 'ml_ai', 'web'],
              description: 'Focus area filter key.'
            },
            origin: {
              type: 'string',
              enum: ['all', 'university', 'personal'],
              description: 'Project origin filter key.'
            }
          }
        },
        outputSchema: {
          type: 'object',
          properties: {
            count: { type: 'number' },
            projects: { type: 'array' }
          }
        },
        execute: async function (args) {
          var opts = args || {};
          var focus = (opts.focus || 'all').toLowerCase();
          var origin = (opts.origin || 'all').toLowerCase();
          clickChip('.project-focus-chips [data-focus="' + focus + '"]');
          clickChip('.project-origin-chips [data-origin="' + origin + '"]');
          var matches = getLiveProjects().filter(function (p) {
            var okFocus = focus === 'all' || (Array.isArray(p.focus) && p.focus.indexOf(focus) !== -1);
            var okOrigin = origin === 'all' || p.origin === origin;
            return okFocus && okOrigin;
          }).map(function (p) {
            return {
              id: p.id,
              title: p.title,
              date: p.date,
              origin: p.origin,
              focus: p.focus,
              tech: p.tech,
              repoLink: p.hasRepoLink ? p.repoLink : null
            };
          });
          return { count: matches.length, projects: matches };
        }
      },
      {
        name: 'get_project_details',
        title: 'Get Project Details',
        description: 'Look up the full description, tech stack, dates, and repository link of a portfolio project by id or title substring.',
        inputSchema: {
          type: 'object',
          required: ['query'],
          properties: {
            query: {
              type: 'string',
              description: 'Project id or keyword from the project title.'
            }
          }
        },
        outputSchema: {
          type: 'object',
          properties: {
            found: { type: 'boolean' },
            project: { type: 'object' }
          }
        },
        execute: async function (args) {
          var q = ((args && args.query) || '').toLowerCase().trim();
          var match = getLiveProjects().find(function (p) {
            return (p.id && p.id.toLowerCase() === q) ||
              (p.title && p.title.toLowerCase().indexOf(q) !== -1);
          });
          if (!match) return { found: false, project: null };
          return {
            found: true,
            project: {
              id: match.id,
              title: match.title,
              date: match.date,
              association: match.association,
              origin: match.origin,
              focus: match.focus,
              badge: match.badge,
              tech: match.tech,
              repoLink: match.hasRepoLink ? match.repoLink : null,
              description: match.description
            }
          };
        }
      },
      {
        name: 'filter_certifications',
        title: 'Filter Portfolio Certifications',
        description: 'Filter verified certifications on the page by category (all, ai, data, leadership) and return matching entries.',
        inputSchema: {
          type: 'object',
          properties: {
            category: {
              type: 'string',
              enum: ['all', 'ai', 'data', 'leadership'],
              description: 'Certification category filter.'
            }
          }
        },
        outputSchema: {
          type: 'object',
          properties: {
            count: { type: 'number' },
            certifications: { type: 'array' }
          }
        },
        execute: async function (args) {
          var category = ((args && args.category) || 'all').toLowerCase();
          clickChip('.cert-category-chips [data-cert-cat="' + category + '"]');
          var certs = readCertificationsFromDom(category);
          return { count: certs.length, certifications: certs };
        }
      },
      {
        name: 'get_contact_info',
        title: 'Get Contact Information',
        description: 'Return Muhammad Hussain Riaz availability, LinkedIn, GitHub, email, and resume link from the page.',
        inputSchema: {
          type: 'object',
          properties: {}
        },
        outputSchema: {
          type: 'object',
          properties: {
            availability: { type: 'string' },
            linkedin: { type: 'string' },
            github: { type: 'string' },
            email: { type: 'string' },
            resume: { type: 'string' }
          }
        },
        execute: async function () {
          var contact = document.getElementById('contact');
          var availEl = contact ? contact.querySelector('p') : null;
          var linkedinEl = contact ? contact.querySelector('a.linkedin') : null;
          var githubEl = contact ? contact.querySelector('a.github') : null;
          var emailEl = contact ? contact.querySelector('a.gmail') : null;
          var resumeEl = document.querySelector('a[href$=".pdf"]');
          return {
            availability: availEl ? availEl.textContent.trim() : '',
            linkedin: linkedinEl ? linkedinEl.href : '',
            github: githubEl ? githubEl.href : '',
            email: emailEl ? emailEl.getAttribute('href').replace(/^mailto:/i, '') : '',
            resume: resumeEl ? resumeEl.href : ''
          };
        }
      }
    ];

    function registerWithToolManager(manager) {
      toolDefs.forEach(function (tool) {
        try {
          var res = manager.registerTool({
            name: tool.name,
            naturalLanguageProperties: {
              title: tool.title,
              description: tool.description,
              inputSchema: tool.inputSchema,
              outputSchema: tool.outputSchema,
              annotations: { readOnlyHint: true }
            },
            execute: tool.execute
          });
          if (res && typeof res.catch === 'function') res.catch(function () {});
        } catch (err) {
          /* silent fallback */
        }
      });
    }

    function registerWithModelContext(ctx) {
      toolDefs.forEach(function (tool) {
        try {
          var res = ctx.registerTool({
            name: tool.name,
            title: tool.title,
            description: tool.description,
            inputSchema: tool.inputSchema,
            annotations: { readOnlyHint: true },
            execute: tool.execute
          });
          if (res && typeof res.catch === 'function') res.catch(function () {});
        } catch (err) {
          /* silent fallback */
        }
      });
    }

    if (typeof window !== 'undefined' && window.toolManager && typeof window.toolManager.registerTool === 'function') {
      registerWithToolManager(window.toolManager);
    } else if (typeof navigator !== 'undefined' && navigator.modelContext && typeof navigator.modelContext.registerTool === 'function') {
      registerWithModelContext(navigator.modelContext);
    } else if (typeof document !== 'undefined' && document.modelContext && typeof document.modelContext.registerTool === 'function') {
      registerWithModelContext(document.modelContext);
    }
  } catch (err) {
    /* WebMCP is optional; never disrupt the human site */
  }
})();
