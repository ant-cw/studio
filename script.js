'use strict';

/*
 * Site configuration
 * The public portfolio and Decap CMS use the same GitHub repository.
 * Markdown content is read from content/articles on the main branch.
 */
const SITE_CONFIG = Object.freeze({
    githubOwner: 'ant-cw',
    githubRepository: 'studio',
    githubBranch: 'main',
    articlesDirectory: 'content/articles',
    articlesPerPage: 100
});

const THEME_STORAGE_KEY = 'siteTheme';
const LEGACY_THEME_STORAGE_KEY = 'capitalTrendTheme';
const ARTICLE_QUERY_PARAM = 'article';
const ARTICLE_ID_PATTERN = /^[a-f0-9]{8}$/i;

const state = {
    articles: [],
    currentView: 'home',
    isDarkMode: false,
    activeArticleId: null,
    lastFocusedElement: null,
    loadError: null
};

const dom = {};

document.addEventListener('DOMContentLoaded', initializeApp, { once: true });

function initializeApp() {
    cacheDOMElements();
    setupEventListeners();
    initializeTheme();
    activateSection(getInitialSection(), false);
    loadCMSArticles();
}

function cacheDOMElements() {
    dom.navLinks = Array.from(document.querySelectorAll('.nav-link'));
    dom.sectionLinks = Array.from(document.querySelectorAll('a[href^="#"]'));
    dom.navList = document.getElementById('primaryNavigation');
    dom.themeToggle = document.getElementById('themeToggle');
    dom.mobileMenuToggle = document.getElementById('mobileMenuToggle');

    dom.searchForm = document.getElementById('searchForm');
    dom.searchInput = document.getElementById('searchInput');
    dom.searchResultsSection = document.getElementById('searchResultsSection');
    dom.searchResultsGrid = document.getElementById('searchResultsGrid');
    dom.clearSearchBtn = document.getElementById('clearSearchBtn');

    dom.homeProjectsGrid = document.getElementById('homeProjectsGrid');
    dom.homeDevlogGrid = document.getElementById('homeDevlogGrid');
    dom.projectsGrid = document.getElementById('projectsGrid');
    dom.devlogGrid = document.getElementById('devlogGrid');
    dom.categoryFilter = document.getElementById('categoryFilter');
    dom.dateFilter = document.getElementById('dateFilter');

    dom.articleModal = document.getElementById('articleModal');
    dom.closeArticleModal = document.getElementById('closeArticleModal');
    dom.modalArticleMeta = document.getElementById('modalArticleMeta');
    dom.modalArticleTitle = document.getElementById('modalArticleTitle');
    dom.modalArticleContent = document.getElementById('modalArticleContent');
}

function setupEventListeners() {
    dom.sectionLinks.forEach((link) => {
        const targetId = link.getAttribute('href')?.replace(/^#/, '');
        if (targetId && document.getElementById(targetId)?.classList.contains('section')) {
            link.addEventListener('click', handleNavigation);
        }
    });

    addListener(dom.themeToggle, 'click', toggleTheme);
    addListener(dom.mobileMenuToggle, 'click', toggleMobileMenu);
    addListener(dom.searchForm, 'submit', handleSearch);
    addListener(dom.clearSearchBtn, 'click', clearSearch);
    addListener(dom.categoryFilter, 'change', renderProjects);
    addListener(dom.dateFilter, 'change', renderProjects);
    addListener(dom.closeArticleModal, 'click', closeArticleModal);
    addListener(dom.articleModal, 'click', handleModalBackdropClick);

    [dom.homeProjectsGrid, dom.homeDevlogGrid, dom.projectsGrid, dom.devlogGrid, dom.searchResultsGrid]
        .filter(Boolean)
        .forEach((grid) => {
            grid.addEventListener('click', handleArticleCardClick);
            grid.addEventListener('keydown', handleArticleCardKeydown);
        });

    window.addEventListener('keydown', handleGlobalKeydown);
    window.addEventListener('popstate', handleBrowserNavigation);
}

function addListener(element, eventName, handler) {
    if (element) element.addEventListener(eventName, handler);
}

/* Navigation */
function getInitialSection() {
    const hash = window.location.hash.replace(/^#/, '');
    return document.getElementById(hash)?.classList.contains('section') ? hash : 'home';
}

function handleNavigation(event) {
    event.preventDefault();
    const targetSectionId = event.currentTarget.getAttribute('href')?.replace(/^#/, '');

    if (!targetSectionId || !document.getElementById(targetSectionId)?.classList.contains('section')) {
        return;
    }

    activateSection(targetSectionId, true);
}

function activateSection(sectionId, updateHistory = true) {
    const targetSection = document.getElementById(sectionId);
    if (!targetSection || !targetSection.classList.contains('section')) return;

    document.querySelectorAll('.section').forEach((section) => {
        section.classList.toggle('active', section.id === sectionId);
    });

    dom.navLinks.forEach((link) => {
        const isActive = link.getAttribute('href') === `#${sectionId}`;
        link.classList.toggle('active', isActive);
        if (isActive) link.setAttribute('aria-current', 'page');
        else link.removeAttribute('aria-current');
    });

    state.currentView = sectionId;
    closeMobileMenu();

    if (updateHistory) {
        // Section navigation closes an open article and removes its query parameter.
        closeArticleModal(false);
        const url = new URL(window.location.href);
        url.searchParams.delete(ARTICLE_QUERY_PARAM);
        url.hash = sectionId;

        if (url.href !== window.location.href) {
            window.history.pushState({ section: sectionId }, '', url);
        }
        window.scrollTo({ top: 0, behavior: 'smooth' });
    }

    if (sectionId === 'home') renderHome();
    else if (sectionId === 'projects') renderProjects();
    else if (sectionId === 'devlog') renderDevlogs();
}

function handleBrowserNavigation() {
    activateSection(getInitialSection(), false);
    syncArticleRoute();
}

function toggleMobileMenu() {
    if (!dom.navList || !dom.mobileMenuToggle) return;
    const isOpen = dom.navList.classList.toggle('show');
    dom.mobileMenuToggle.setAttribute('aria-expanded', String(isOpen));
    dom.mobileMenuToggle.setAttribute('aria-label', isOpen ? 'Close navigation menu' : 'Open navigation menu');
}

function closeMobileMenu() {
    if (!dom.navList || !dom.mobileMenuToggle) return;
    dom.navList.classList.remove('show');
    dom.mobileMenuToggle.setAttribute('aria-expanded', 'false');
    dom.mobileMenuToggle.setAttribute('aria-label', 'Open navigation menu');
}

/* Theme */
function initializeTheme() {
    let savedTheme = null;
    try {
        savedTheme = localStorage.getItem(THEME_STORAGE_KEY)
            || localStorage.getItem(LEGACY_THEME_STORAGE_KEY);
    } catch (error) {
        console.warn('Theme preference could not be read from local storage.', error);
    }

    state.isDarkMode = savedTheme === 'dark';
    applyTheme();
}

function toggleTheme() {
    state.isDarkMode = !state.isDarkMode;
    applyTheme();
    try {
        localStorage.setItem(THEME_STORAGE_KEY, state.isDarkMode ? 'dark' : 'light');
    } catch (error) {
        console.warn('Theme preference could not be saved.', error);
    }
}

function applyTheme() {
    if (state.isDarkMode) document.body.setAttribute('data-theme', 'dark');
    else document.body.removeAttribute('data-theme');

    if (dom.themeToggle) {
        dom.themeToggle.textContent = state.isDarkMode ? '☀️' : '🌙';
        dom.themeToggle.setAttribute('aria-label', state.isDarkMode ? 'Switch to light theme' : 'Switch to dark theme');
        dom.themeToggle.setAttribute('title', state.isDarkMode ? 'Switch to light theme' : 'Switch to dark theme');
    }
}

/* Content loading */
async function loadCMSArticles() {
    setLoadingMessages();
    state.loadError = null;

    const directoryUrl = new URL(
        `https://api.github.com/repos/${SITE_CONFIG.githubOwner}/${SITE_CONFIG.githubRepository}/contents/${SITE_CONFIG.articlesDirectory}`
    );
    directoryUrl.searchParams.set('ref', SITE_CONFIG.githubBranch);
    directoryUrl.searchParams.set('per_page', String(SITE_CONFIG.articlesPerPage));

    try {
        const response = await fetch(directoryUrl.toString(), {
            headers: { Accept: 'application/vnd.github+json' },
            cache: 'no-store'
        });
        if (!response.ok) throw new Error(getGitHubErrorMessage(response.status));

        const directoryEntries = await response.json();
        if (!Array.isArray(directoryEntries)) {
            throw new Error('The GitHub content directory response was not a file list.');
        }

        const markdownFiles = directoryEntries.filter((entry) => (
            entry && entry.type === 'file' && typeof entry.name === 'string'
            && entry.name.toLowerCase().endsWith('.md')
        ));

        const results = await Promise.allSettled(markdownFiles.map((file) => loadSingleMarkdownFile(file)));
        const loadedArticles = results
            .filter((result) => result.status === 'fulfilled' && result.value)
            .map((result) => result.value);

        state.articles = validateArticleIds(loadedArticles).sort(compareArticlesByDate);

        const failedFiles = results.filter((result) => result.status === 'rejected').length;
        if (failedFiles > 0) console.warn(`${failedFiles} Markdown file(s) could not be loaded.`);

        updateCategoryOptions();
        renderAllContent();
        // Resolve direct links only after all Markdown files and their IDs are loaded.
        syncArticleRoute();
    } catch (error) {
        state.articles = [];
        state.loadError = error instanceof Error ? error.message : 'An unknown error occurred.';
        console.error('Unable to load CMS articles:', error);
        renderAllContent();
        syncArticleRoute();
    }
}

function validateArticleIds(articles) {
    const validArticles = [];
    const idCounts = new Map();

    articles.forEach((article) => {
        if (!article.id || !ARTICLE_ID_PATTERN.test(article.id)) {
            console.warn(`Article excluded: "${article.fileName}" has a missing or invalid Frontmatter id. Use exactly 8 hexadecimal characters.`);
            return;
        }
        idCounts.set(article.id, (idCounts.get(article.id) || 0) + 1);
    });

    const duplicateIds = new Set(
        [...idCounts.entries()].filter(([, count]) => count > 1).map(([id]) => id)
    );

    if (duplicateIds.size) {
        duplicateIds.forEach((id) => {
            const files = articles.filter((article) => article.id === id).map((article) => article.fileName);
            console.error(`Duplicate article ID "${id}" found in: ${files.join(', ')}. All articles with this ID were excluded.`);
        });
    }

    articles.forEach((article) => {
        if (article.id && ARTICLE_ID_PATTERN.test(article.id) && !duplicateIds.has(article.id)) {
            validArticles.push(article);
        }
    });

    return validArticles;
}

function getGitHubErrorMessage(status) {
    if (status === 404) {
        return 'The content/articles directory was not found in the studio repository. Create that directory and add Markdown files through the CMS.';
    }
    if (status === 403) return 'GitHub API rate limit reached. Please try again later.';
    return `GitHub returned an HTTP ${status} response while loading content.`;
}

async function loadSingleMarkdownFile(file) {
    const downloadUrl = file.download_url || getRawMarkdownUrl(file.name);
    const response = await fetch(downloadUrl, { cache: 'no-store' });
    if (!response.ok) throw new Error(`Could not load ${file.name} (HTTP ${response.status}).`);
    const markdown = await response.text();
    return parseMarkdownArticle(markdown, file.name);
}

function getRawMarkdownUrl(fileName) {
    const encodedPath = `${SITE_CONFIG.articlesDirectory}/${encodeURIComponent(fileName)}`;
    return `https://raw.githubusercontent.com/${SITE_CONFIG.githubOwner}/${SITE_CONFIG.githubRepository}/${SITE_CONFIG.githubBranch}/${encodedPath}`;
}

function parseMarkdownArticle(rawContent, fileName) {
    const { frontmatter, body } = extractFrontmatter(rawContent);
    const rawType = String(frontmatter.type || frontmatter.content_type || '').trim().toLowerCase();
    const rawCategory = String(frontmatter.category || '').trim();
    const categoryType = rawCategory.toLowerCase();
    const projectTypes = ['project', 'projects', 'game', 'games', 'portfolio'];
    const isProject = projectTypes.includes(rawType) || (!rawType && projectTypes.includes(categoryType));

    const type = isProject ? 'project' : 'devlog';
    const title = String(frontmatter.title || createTitleFromFilename(fileName)).trim();
    const category = rawCategory || (isProject ? 'Project' : 'Devlog');
    const parsedDate = frontmatter.date ? new Date(frontmatter.date) : null;
    const date = parsedDate && !Number.isNaN(parsedDate.getTime()) ? parsedDate.toISOString() : '';
    const renderedMarkdown = renderMarkdown(body);
    const description = String(
        frontmatter.description || frontmatter.excerpt || getPlainText(renderedMarkdown).slice(0, 180)
    ).trim();
    const image = frontmatter.image || frontmatter.cover || frontmatter.thumbnail || '';
    const imageUrl = image ? resolveAssetUrl(String(image).trim()) : '';

    return {
        // The immutable routing ID comes from Frontmatter, never from the filename.
        id: String(frontmatter.id ?? '').trim().toLowerCase(),
        fileName,
        title,
        type,
        category,
        date,
        author: String(frontmatter.author || 'C.W. Kim'),
        description,
        contentHtml: sanitizeMarkdownHtml(renderedMarkdown),
        imageUrl,
        featured: parseBoolean(frontmatter.featured),
        tags: normalizeList(frontmatter.tags),
        searchText: `${title} ${category} ${description} ${getPlainText(renderedMarkdown)}`.toLowerCase()
    };
}

function extractFrontmatter(rawContent) {
    const match = String(rawContent).match(/^---\s*\r?\n([\s\S]*?)\r?\n---\s*(?:\r?\n|$)/);
    if (!match) return { frontmatter: {}, body: String(rawContent).trim() };
    return {
        frontmatter: parseSimpleFrontmatter(match[1]),
        body: String(rawContent).slice(match[0].length).trim()
    };
}

/*
 * This small frontmatter reader supports the scalar fields used by the site.
 * Decap CMS writes normal YAML frontmatter; list values such as tags can be
 * written as a YAML inline list (e.g. tags: [Godot, Prototype]).
 */
function parseSimpleFrontmatter(frontmatterText) {
    const data = {};
    const lines = String(frontmatterText).split(/\r?\n/);

    for (let index = 0; index < lines.length; index += 1) {
        const line = lines[index];
        const trimmedLine = line.trim();
        if (!trimmedLine || trimmedLine.startsWith('#')) continue;

        const colonIndex = line.indexOf(':');
        if (colonIndex <= 0) continue;
        const key = line.slice(0, colonIndex).trim();
        const rawValue = line.slice(colonIndex + 1).trim();
        if (!key) continue;

        if (rawValue === '|' || rawValue === '|-' || rawValue === '>' || rawValue === '>-') {
            const blockLines = [];
            const currentIndent = line.match(/^\s*/)[0].length;
            let nextIndex = index + 1;
            while (nextIndex < lines.length) {
                const nextLine = lines[nextIndex];
                if (nextLine.trim() && nextLine.match(/^\s*/)[0].length <= currentIndent) break;
                blockLines.push(nextLine.trim());
                nextIndex += 1;
            }
            data[key] = rawValue.startsWith('>') ? blockLines.join(' ').trim() : blockLines.join('\n').trim();
            index = nextIndex - 1;
            continue;
        }

        if (rawValue === '') {
            const listItems = [];
            const currentIndent = line.match(/^\s*/)[0].length;
            let nextIndex = index + 1;
            while (nextIndex < lines.length) {
                const nextLine = lines[nextIndex];
                const itemMatch = nextLine.match(/^\s+-\s+(.*)$/);
                if (itemMatch) {
                    listItems.push(parseFrontmatterValue(itemMatch[1]));
                    nextIndex += 1;
                    continue;
                }
                if (!nextLine.trim()) {
                    nextIndex += 1;
                    continue;
                }
                if (nextLine.match(/^\s*/)[0].length <= currentIndent) break;
                break;
            }
            data[key] = listItems;
            index = nextIndex - 1;
            continue;
        }
        data[key] = parseFrontmatterValue(rawValue);
    }
    return data;
}

function parseFrontmatterValue(value) {
    const text = String(value).trim();
    if (!text) return '';
    if (text.startsWith('"') && text.endsWith('"')) {
        try { return JSON.parse(text); }
        catch (error) { return text.slice(1, -1); }
    }
    if (text.startsWith("'") && text.endsWith("'")) return text.slice(1, -1).replace(/''/g, "'");
    if (text.toLowerCase() === 'true') return true;
    if (text.toLowerCase() === 'false') return false;
    if (text.startsWith('[') && text.endsWith(']')) {
        return text.slice(1, -1).split(',').map((item) => item.trim().replace(/^['"]|['"]$/g, '')).filter(Boolean);
    }
    return text;
}

function renderMarkdown(markdown) {
    if (window.marked && typeof window.marked.parse === 'function') return window.marked.parse(markdown);
    return `<p>${escapeHTML(markdown).replace(/\r?\n/g, '<br>')}</p>`;
}

function sanitizeMarkdownHtml(html) {
    const template = document.createElement('template');
    template.innerHTML = String(html);
    const allowedTags = new Set([
        'A', 'BLOCKQUOTE', 'BR', 'CODE', 'DEL', 'EM', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6',
        'HR', 'IMG', 'LI', 'OL', 'P', 'PRE', 'STRONG', 'TABLE', 'TBODY', 'TD', 'TH', 'THEAD', 'TR', 'UL'
    ]);

    const cleanNode = (parent) => {
        Array.from(parent.childNodes).forEach((node) => {
            if (node.nodeType !== Node.ELEMENT_NODE) return;
            if (!allowedTags.has(node.tagName)) {
                node.replaceWith(document.createTextNode(node.textContent || ''));
                return;
            }
            Array.from(node.attributes).forEach((attribute) => {
                const attributeName = attribute.name.toLowerCase();
                const allowedAttribute = (node.tagName === 'A' && ['href', 'title'].includes(attributeName))
                    || (node.tagName === 'IMG' && ['src', 'alt', 'title'].includes(attributeName));
                if (!allowedAttribute) node.removeAttribute(attribute.name);
            });
            if (node.tagName === 'A') {
                const href = node.getAttribute('href');
                const resolvedHref = resolveContentLink(href);
                if (!resolvedHref) node.removeAttribute('href');
                else {
                    node.setAttribute('href', resolvedHref);
                    if (/^https?:\/\//i.test(resolvedHref)) {
                        node.setAttribute('target', '_blank');
                        node.setAttribute('rel', 'noopener noreferrer');
                    }
                }
            }
            if (node.tagName === 'IMG') {
                const src = node.getAttribute('src');
                const resolvedSrc = resolveAssetUrl(src || '');
                if (!resolvedSrc) {
                    node.remove();
                    return;
                }
                node.setAttribute('src', resolvedSrc);
                node.setAttribute('loading', 'lazy');
            }
            cleanNode(node);
        });
    };
    cleanNode(template.content);
    return template.innerHTML;
}

function isSafeUrl(value, allowedProtocols) {
    if (!value) return false;
    try {
        const parsedUrl = new URL(value, window.location.href);
        return allowedProtocols.includes(parsedUrl.protocol);
    } catch (error) {
        return false;
    }
}

function resolveAssetUrl(value) {
    const rawValue = String(value || '').trim();
    if (!rawValue) return '';
    try {
        const siteBaseUrl = `${window.location.origin}${getSiteBasePath()}`;
        const relativePath = rawValue.startsWith('/') ? rawValue.slice(1) : rawValue;
        const resolved = new URL(relativePath, siteBaseUrl);
        return ['http:', 'https:'].includes(resolved.protocol) ? resolved.href : '';
    } catch (error) {
        return '';
    }
}

function resolveContentLink(value) {
    const rawValue = String(value || '').trim();
    if (!rawValue) return '';
    if (rawValue.startsWith('#')) return rawValue;
    if (/^(mailto:|tel:)/i.test(rawValue)) return rawValue;
    if (/^https?:\/\//i.test(rawValue)) return isSafeUrl(rawValue, ['http:', 'https:']) ? rawValue : '';
    return resolveAssetUrl(rawValue);
}

function getSiteBasePath() {
    const path = window.location.pathname;
    return path.endsWith('/') ? path : path.slice(0, path.lastIndexOf('/') + 1);
}

function createTitleFromFilename(fileName) {
    return String(fileName).replace(/\.md$/i, '').replace(/[-_]+/g, ' ').replace(/\b\w/g, (character) => character.toUpperCase());
}

function parseBoolean(value) {
    return value === true || String(value).toLowerCase() === 'true';
}

function normalizeList(value) {
    if (Array.isArray(value)) return value.map((item) => String(item).trim()).filter(Boolean);
    if (typeof value === 'string' && value.trim()) return value.split(',').map((item) => item.trim()).filter(Boolean);
    return [];
}

function getPlainText(html) {
    const container = document.createElement('div');
    container.innerHTML = String(html);
    return (container.textContent || container.innerText || '').replace(/\s+/g, ' ').trim();
}

function compareArticlesByDate(first, second) {
    const firstDate = first.date ? new Date(first.date).getTime() : 0;
    const secondDate = second.date ? new Date(second.date).getTime() : 0;
    return secondDate - firstDate;
}

/* Rendering */
function setLoadingMessages() {
    setGridMessage(dom.homeProjectsGrid, 'Loading projects...');
    setGridMessage(dom.projectsGrid, 'Loading projects...');
    setGridMessage(dom.homeDevlogGrid, 'Loading development notes...');
    setGridMessage(dom.devlogGrid, 'Loading development notes...');
}

function renderAllContent() {
    updateCategoryOptions();
    renderHome();
    renderProjects();
    renderDevlogs();
    if (dom.searchInput?.value.trim()) renderSearchResults(dom.searchInput.value.trim());
}

function renderHome() {
    const projects = getProjects();
    const featuredProjects = projects.filter((article) => article.featured === true);
    const homeProjects = featuredProjects.slice(0, 3);
    const homeDevlogs = getDevlogs().slice(0, 3);

    renderArticleGrid(dom.homeProjectsGrid, homeProjects, getEmptyMessage('No featured projects have been published yet.'));
    renderArticleGrid(dom.homeDevlogGrid, homeDevlogs, getEmptyMessage('No development notes have been published yet.'));
}

function renderProjects() {
    if (!dom.projectsGrid) return;
    const category = dom.categoryFilter?.value || '';
    const dateFilter = dom.dateFilter?.value || '';
    let projects = getProjects();
    if (category) projects = projects.filter((article) => article.category === category);
    if (dateFilter) {
        const cutoff = getDateCutoff(dateFilter);
        if (cutoff) projects = projects.filter((article) => article.date && new Date(article.date) >= cutoff);
    }
    renderArticleGrid(dom.projectsGrid, projects, getEmptyMessage('No projects match the selected filters.'));
}

function renderDevlogs() {
    renderArticleGrid(dom.devlogGrid, getDevlogs(), getEmptyMessage('No development notes have been published yet.'));
}

function getProjects() { return state.articles.filter((article) => article.type === 'project'); }
function getDevlogs() { return state.articles.filter((article) => article.type !== 'project'); }

function getDateCutoff(filterValue) {
    const now = new Date();
    if (filterValue === 'today') return new Date(now.getFullYear(), now.getMonth(), now.getDate());
    if (filterValue === 'week') return new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    if (filterValue === 'month') return new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    return null;
}

function updateCategoryOptions() {
    if (!dom.categoryFilter) return;
    const previousValue = dom.categoryFilter.value;
    const categories = [...new Set(getProjects().map((article) => article.category).filter(Boolean))]
        .sort((first, second) => first.localeCompare(second));
    dom.categoryFilter.innerHTML = '<option value="">All Categories</option>'
        + categories.map((category) => `<option value="${escapeHTML(category)}">${escapeHTML(category)}</option>`).join('');
    if (categories.includes(previousValue)) dom.categoryFilter.value = previousValue;
}

function renderArticleGrid(grid, articles, emptyMessage) {
    if (!grid) return;
    if (!articles.length) {
        setGridMessage(grid, emptyMessage);
        return;
    }
    grid.innerHTML = articles.map((article) => createArticleCard(article)).join('');
}

function setGridMessage(grid, message) {
    if (grid) grid.innerHTML = `<p class="empty-state">${escapeHTML(message)}</p>`;
}

function getEmptyMessage(defaultMessage) {
    return state.loadError ? `Content could not be loaded. ${state.loadError}` : defaultMessage;
}

function createArticleCard(article) {
    const articleId = escapeHTML(article.id);
    const title = escapeHTML(article.title);
    const category = escapeHTML(article.category);
    const description = escapeHTML(article.description || 'Open this entry to read more.');
    const date = article.date ? escapeHTML(formatDate(article.date)) : 'Date not specified';
    const imageHtml = article.imageUrl
        ? `<div class="card-image-wrap"><img class="card-image" src="${escapeHTML(article.imageUrl)}" alt="${title}" loading="lazy"></div>`
        : '';
    const tagsHtml = article.tags.length
        ? `<div class="article-card-footer">${article.tags.slice(0, 4).map((tag) => `<span class="article-tag">${escapeHTML(tag)}</span>`).join('')}</div>`
        : '';
    const cardTypeClass = article.type === 'project' ? 'project-card' : 'devlog-card';
    return `
        <article class="article-card ${cardTypeClass}" data-article-id="${articleId}"
            role="button" tabindex="0" aria-label="Open ${title}">
            ${imageHtml}
            <div class="article-card-body">
                <div class="article-meta">
                    <span class="article-category">${category}</span>
                    <time>${date}</time>
                </div>
                <h3 class="article-title">${title}</h3>
                <p class="article-excerpt">${description}</p>
                ${tagsHtml}
            </div>
        </article>
    `;
}

function formatDate(dateValue) {
    const date = new Date(dateValue);
    if (Number.isNaN(date.getTime())) return 'Date not specified';
    return date.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
}

/* Search */
function handleSearch(event) {
    event.preventDefault();
    const query = dom.searchInput?.value.trim() || '';
    if (!query) {
        clearSearch();
        return;
    }
    renderSearchResults(query);
}

function renderSearchResults(query) {
    if (!dom.searchResultsSection || !dom.searchResultsGrid) return;
    const normalizedQuery = query.toLowerCase();
    const matches = state.articles.filter((article) => (
        article.searchText.includes(normalizedQuery)
        || article.tags.some((tag) => tag.toLowerCase().includes(normalizedQuery))
    ));
    dom.searchResultsSection.classList.remove('hidden');
    renderArticleGrid(dom.searchResultsGrid, matches, matches.length ? '' : `No results found for “${query}”.`);
}

function clearSearch() {
    if (dom.searchInput) dom.searchInput.value = '';
    dom.searchResultsSection?.classList.add('hidden');
    dom.searchResultsGrid?.replaceChildren();
    dom.searchInput?.focus();
}

/* Article modal and URL routing */
function handleArticleCardClick(event) {
    const card = event.target.closest('[data-article-id]');
    if (!card || !event.currentTarget.contains(card)) return;
    openArticleModal(card.dataset.articleId, true);
}

function handleArticleCardKeydown(event) {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    const card = event.target.closest('[data-article-id]');
    if (!card || !event.currentTarget.contains(card)) return;
    event.preventDefault();
    openArticleModal(card.dataset.articleId, true);
}

function openArticleModal(articleId, updateHistory = false) {
    const article = state.articles.find((item) => item.id === articleId);
    if (!article || !dom.articleModal || !dom.modalArticleTitle || !dom.modalArticleContent) return;

    const isAlreadyOpen = state.activeArticleId === articleId
        && !dom.articleModal.classList.contains('hidden');
    if (isAlreadyOpen) return;

    if (updateHistory) {
        const url = new URL(window.location.href);
        url.searchParams.set(ARTICLE_QUERY_PARAM, articleId);
        window.history.pushState(
            { ...(window.history.state || {}), section: state.currentView, articleModal: true, articleId },
            '',
            url
        );
    }

    if (dom.articleModal.classList.contains('hidden')) {
        state.lastFocusedElement = document.activeElement;
    }
    state.activeArticleId = articleId;
    dom.modalArticleTitle.textContent = article.title;
    dom.modalArticleContent.innerHTML = article.contentHtml;
    renderModalMeta(article);
    dom.articleModal.classList.remove('hidden');
    dom.articleModal.setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';
    dom.closeArticleModal?.focus();
}

function syncArticleRoute() {
    const url = new URL(window.location.href);
    const articleId = url.searchParams.get(ARTICLE_QUERY_PARAM);

    if (!articleId) {
        if (state.activeArticleId !== null) closeArticleModal(false);
        return;
    }

    if (!ARTICLE_ID_PATTERN.test(articleId)) {
        console.warn(`Invalid article URL parameter: "${articleId}". Article IDs must contain exactly 8 hexadecimal characters.`);
        if (state.activeArticleId !== null) closeArticleModal(false);
        return;
    }

    const normalizedId = articleId.toLowerCase();
    const article = state.articles.find((item) => item.id === normalizedId);
    if (!article) {
        console.warn(`No article was found for ID "${normalizedId}". Check the URL and the Markdown Frontmatter id.`);
        if (state.activeArticleId !== null) closeArticleModal(false);
        return;
    }

    openArticleModal(normalizedId, false);
}

function renderModalMeta(article) {
    if (!dom.modalArticleMeta) return;
    dom.modalArticleMeta.replaceChildren();
    const category = document.createElement('span');
    category.className = 'article-category';
    category.textContent = article.category;
    dom.modalArticleMeta.appendChild(category);
    const date = document.createElement('span');
    date.textContent = article.date ? formatDate(article.date) : 'Date not specified';
    dom.modalArticleMeta.appendChild(date);
    if (article.author) {
        const author = document.createElement('span');
        author.textContent = `By ${article.author}`;
        dom.modalArticleMeta.appendChild(author);
    }
}

function closeArticleModal(updateHistory = true) {
    if (!dom.articleModal) return;
    const wasOpen = !dom.articleModal.classList.contains('hidden');
    if (!wasOpen && state.activeArticleId === null) return;

    if (updateHistory) {
        const url = new URL(window.location.href);
        if (url.searchParams.has(ARTICLE_QUERY_PARAM)) {
            const currentId = url.searchParams.get(ARTICLE_QUERY_PARAM)?.toLowerCase();
            const isModalHistoryEntry = window.history.state?.articleModal === true
                && window.history.state?.articleId === currentId;
            if (isModalHistoryEntry) {
                // Back navigation removes the modal entry and enables Forward to reopen it.
                window.history.back();
                return;
            }
            // A directly opened URL has no modal history entry to go back to.
            url.searchParams.delete(ARTICLE_QUERY_PARAM);
            window.history.replaceState({ ...(window.history.state || {}), articleModal: false, articleId: null }, '', url);
        }
    }

    dom.articleModal.classList.add('hidden');
    dom.articleModal.setAttribute('aria-hidden', 'true');
    document.body.style.overflow = '';
    state.activeArticleId = null;

    if (state.lastFocusedElement instanceof HTMLElement) state.lastFocusedElement.focus();
}

function handleModalBackdropClick(event) {
    if (event.target === dom.articleModal) closeArticleModal();
}

function handleGlobalKeydown(event) {
    if (event.key === 'Escape' && dom.articleModal && !dom.articleModal.classList.contains('hidden')) {
        closeArticleModal();
    }
}

/* Utilities */
function escapeHTML(value) {
    return String(value ?? '').replace(/[&<>"']/g, (character) => {
        const replacements = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
        return replacements[character];
    });
}
