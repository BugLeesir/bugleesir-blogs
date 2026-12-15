(function () {
  'use strict';

  var POSTS_KEY = 'lee-blog-posts-v1';
  var DRAFTS_KEY = 'lee-blog-drafts-v1';
  var settings = window.BLOG_SETTINGS || { baseurl: '' };
  var toastTimer;

  function readStore(key, fallback) {
    try {
      var value = JSON.parse(localStorage.getItem(key));
      return value || fallback;
    } catch (error) {
      return fallback;
    }
  }

  function writeStore(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (error) {
      toast('存储空间不足，请改用媒体外链或导出 Markdown 备份', 'error');
      return false;
    }
  }

  function getLocalPosts() {
    return readStore(POSTS_KEY, []).filter(function (post) {
      return post && post.status === 'published';
    }).sort(function (a, b) {
      return new Date(b.updatedAt || b.date) - new Date(a.updatedAt || a.date);
    });
  }

  function getDrafts() {
    return readStore(DRAFTS_KEY, []);
  }

  function saveDrafts(drafts) {
    return writeStore(DRAFTS_KEY, drafts);
  }

  function escapeHTML(value) {
    return String(value == null ? '' : value).replace(/[&<>'"]/g, function (character) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[character];
    });
  }

  function decodeEntities(value) {
    var textarea = document.createElement('textarea');
    textarea.innerHTML = value;
    return textarea.value;
  }

  function safeURL(value, media) {
    var url = decodeEntities(String(value || '').trim());
    if (/^(https?:\/\/|blob:)/i.test(url)) return escapeHTML(url);
    if (media && /^data:(image|audio|video)\//i.test(url)) return escapeHTML(url);
    if (url.charAt(0) === '/' && url.charAt(1) !== '/') return escapeHTML(url);
    return '';
  }

  function plainText(markdown) {
    return String(markdown || '')
      .replace(/```[\s\S]*?```/g, ' ')
      .replace(/@(?:audio|video|embed)(?:\[[^\]]*\])?\([^)]*\)/g, ' ')
      .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
      .replace(/[#>*_`~|\-]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function readingTime(markdown) {
    var text = plainText(markdown);
    var chinese = (text.match(/[\u3400-\u9fff]/g) || []).length;
    var words = (text.replace(/[\u3400-\u9fff]/g, ' ').match(/[\w]+/g) || []).length;
    return Math.max(1, Math.ceil((chinese + words * 2) / 350));
  }

  function categoryFor(post) {
    var title = typeof post === 'string' ? post : (post.title || '');
    var tags = typeof post === 'string' ? '' : (post.tags || []).join(' ');
    var value = title + ' ' + tags;
    if (/罗马数字|数组|两数之和|搜索插入|加一|移除元素|只出现一次|缓冲区|算法/i.test(value)) return '算法练习';
    if (/Steam|串流|手柄|看书|双系统|Surface|白板|磁盘管理|内存卡|数字生活/i.test(value)) return '数字生活';
    if (/快捷键|软件|工具|vim|VSCode|Visual Studio|IDEA|Excel|mklink|批处理|github加速|图床/i.test(value)) return '效率工具';
    return '开发技术';
  }

  function inlineMarkdown(value) {
    var code = [];
    var text = String(value || '').replace(/`([^`]+)`/g, function (_, content) {
      code.push(content);
      return '\u0000CODE' + (code.length - 1) + '\u0000';
    });
    text = escapeHTML(text);
    text = text.replace(/!\[([^\]]*)\]\(([^\s)]+)(?:\s+[&quot;‘“](.*?)[&quot;’”])?\)/g, function (_, alt, url) {
      var src = safeURL(url, true);
      return src ? '<img src="' + src + '" alt="' + alt + '" loading="lazy">' : alt;
    });
    text = text.replace(/\[([^\]]+)\]\(([^\s)]+)\)/g, function (_, label, url) {
      var href = safeURL(url, false);
      if (!href && /^mailto:/i.test(decodeEntities(url))) href = escapeHTML(decodeEntities(url));
      return href ? '<a href="' + href + '" target="_blank" rel="noopener">' + label + '</a>' : label;
    });
    text = text.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
      .replace(/__([^_]+)__/g, '<strong>$1</strong>')
      .replace(/~~([^~]+)~~/g, '<del>$1</del>')
      .replace(/(^|[^*])\*([^*]+)\*/g, '$1<em>$2</em>');
    text = text.replace(/\u0000CODE(\d+)\u0000/g, function (_, index) {
      return '<code>' + escapeHTML(code[Number(index)]) + '</code>';
    });
    return text;
  }

  function embedURL(value) {
    var url = decodeEntities(value);
    var match;
    if (/youtu\.be\//i.test(url)) {
      match = url.match(/youtu\.be\/([\w-]+)/i);
      return match ? 'https://www.youtube-nocookie.com/embed/' + match[1] : '';
    }
    if (/youtube\.com/i.test(url)) {
      match = url.match(/[?&]v=([\w-]+)/i);
      return match ? 'https://www.youtube-nocookie.com/embed/' + match[1] : '';
    }
    if (/bilibili\.com/i.test(url)) {
      match = url.match(/(BV[\w]+)/i);
      return match ? 'https://player.bilibili.com/player.html?bvid=' + match[1] + '&autoplay=0' : '';
    }
    return '';
  }

  function isBlockStart(line) {
    return /^(#{1,6}\s|```|>|---\s*$|[-*+]\s+|\d+\.\s+|@(?:audio|video|embed)|\|)/.test(line.trim());
  }

  function renderMarkdown(markdown) {
    var lines = String(markdown || '').replace(/\r\n?/g, '\n').split('\n');
    var html = [];
    var slugCounts = {};
    var i = 0;

    function headingID(text) {
      var base = plainText(text).toLowerCase().replace(/[^\w\u3400-\u9fff]+/g, '-').replace(/^-|-$/g, '') || 'section';
      slugCounts[base] = (slugCounts[base] || 0) + 1;
      return base + (slugCounts[base] > 1 ? '-' + slugCounts[base] : '');
    }

    while (i < lines.length) {
      var line = lines[i];
      var trimmed = line.trim();
      var match;
      if (!trimmed) { i += 1; continue; }

      if (/^```/.test(trimmed)) {
        var language = trimmed.slice(3).trim();
        var codeLines = [];
        i += 1;
        while (i < lines.length && !/^```/.test(lines[i].trim())) { codeLines.push(lines[i]); i += 1; }
        i += 1;
        html.push('<div class="md-code modern-code-block"><div class="code-header"><span class="code-dots" aria-hidden="true"><i></i><i></i><i></i></span><span class="code-language">' + escapeHTML(language || 'text') + '</span><button class="code-copy" type="button" data-code-copy><svg viewBox="0 0 16 16" fill="none" aria-hidden="true"><rect x="5.5" y="5.5" width="8" height="8" rx="1.5" stroke="currentColor"/><path d="M10.5 5.5v-2a1 1 0 0 0-1-1h-6a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2" stroke="currentColor" stroke-linecap="round"/></svg><span data-copy-label>复制</span></button></div><pre><code>' + escapeHTML(codeLines.join('\n')) + '</code></pre></div>');
        continue;
      }

      match = trimmed.match(/^(#{1,6})\s+(.+)$/);
      if (match) {
        var level = match[1].length;
        html.push('<h' + level + ' id="' + headingID(match[2]) + '">' + inlineMarkdown(match[2]) + '</h' + level + '>');
        i += 1;
        continue;
      }

      match = trimmed.match(/^@(audio|video|embed)(?:\[([^\]]*)\])?\(([^)]+)\)$/);
      if (match) {
        var type = match[1];
        var label = match[2] || (type === 'audio' ? '音频' : type === 'video' ? '视频' : '在线视频');
        var source = safeURL(match[3], true);
        if (type === 'audio' && source) {
          html.push('<figure class="md-media md-media--audio"><audio controls preload="metadata" src="' + source + '">你的浏览器不支持音频播放。</audio><figcaption>' + escapeHTML(label) + '</figcaption></figure>');
        } else if (type === 'video' && source) {
          html.push('<figure class="md-media"><video controls preload="metadata" playsinline src="' + source + '">你的浏览器不支持视频播放。</video><figcaption>' + escapeHTML(label) + '</figcaption></figure>');
        } else if (type === 'embed') {
          var embed = embedURL(match[3]);
          html.push(embed ? '<figure class="md-media md-media--embed"><div><iframe src="' + escapeHTML(embed) + '" title="' + escapeHTML(label) + '" loading="lazy" allow="accelerometer; autoplay; clipboard-write; encrypted-media; picture-in-picture" allowfullscreen></iframe></div><figcaption>' + escapeHTML(label) + '</figcaption></figure>' : '<p><a href="' + source + '" target="_blank" rel="noopener">' + escapeHTML(label) + '</a></p>');
        }
        i += 1;
        continue;
      }

      if (/^---+$/.test(trimmed)) { html.push('<hr>'); i += 1; continue; }

      if (/^>/.test(trimmed)) {
        var quote = [];
        while (i < lines.length && /^>/.test(lines[i].trim())) { quote.push(lines[i].trim().replace(/^>\s?/, '')); i += 1; }
        html.push('<blockquote>' + quote.map(function (item) { return '<p>' + inlineMarkdown(item) + '</p>'; }).join('') + '</blockquote>');
        continue;
      }

      if (/^\|/.test(trimmed) && i + 1 < lines.length && /^\|?[\s:|-]+\|/.test(lines[i + 1].trim())) {
        var headers = trimmed.replace(/^\||\|$/g, '').split('|');
        i += 2;
        var rows = [];
        while (i < lines.length && /^\|/.test(lines[i].trim())) {
          rows.push(lines[i].trim().replace(/^\||\|$/g, '').split('|'));
          i += 1;
        }
        html.push('<div class="md-table"><table><thead><tr>' + headers.map(function (cell) { return '<th>' + inlineMarkdown(cell.trim()) + '</th>'; }).join('') + '</tr></thead><tbody>' + rows.map(function (row) { return '<tr>' + row.map(function (cell) { return '<td>' + inlineMarkdown(cell.trim()) + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table></div>');
        continue;
      }

      match = trimmed.match(/^([-*+]|\d+\.)\s+(.+)$/);
      if (match) {
        var ordered = /^\d/.test(match[1]);
        var items = [];
        var listPattern = ordered ? /^\d+\.\s+/ : /^[-*+]\s+/;
        while (i < lines.length && listPattern.test(lines[i].trim())) {
          items.push(lines[i].trim().replace(listPattern, ''));
          i += 1;
        }
        html.push('<' + (ordered ? 'ol' : 'ul') + '>' + items.map(function (item) { return '<li>' + inlineMarkdown(item) + '</li>'; }).join('') + '</' + (ordered ? 'ol' : 'ul') + '>');
        continue;
      }

      var paragraph = [trimmed];
      i += 1;
      while (i < lines.length && lines[i].trim() && !isBlockStart(lines[i])) { paragraph.push(lines[i].trim()); i += 1; }
      html.push('<p>' + paragraph.map(inlineMarkdown).join('<br>') + '</p>');
    }
    return html.join('');
  }

  function toast(message, type) {
    var element = document.querySelector('[data-site-toast]');
    if (!element) return;
    clearTimeout(toastTimer);
    element.textContent = message;
    element.className = 'site-toast is-visible' + (type ? ' is-' + type : '');
    toastTimer = setTimeout(function () { element.classList.remove('is-visible'); }, 3200);
  }

  function initTheme() {
    document.querySelectorAll('[data-theme-toggle]').forEach(function (button) {
      button.addEventListener('click', function () {
        var next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
        document.documentElement.dataset.theme = next;
        try { localStorage.setItem('lee-blog-theme', next); } catch (error) { /* no-op */ }
        button.setAttribute('aria-label', next === 'dark' ? '切换到浅色模式' : '切换到深色模式');
      });
    });
  }

  function initMenu() {
    var toggle = document.querySelector('[data-menu-toggle]');
    var menu = document.querySelector('[data-mobile-menu]');
    if (!toggle || !menu) return;
    toggle.addEventListener('click', function () {
      var open = menu.classList.toggle('is-open');
      toggle.setAttribute('aria-expanded', String(open));
    });
  }

  function initSearch() {
    var palette = document.querySelector('[data-search-palette]');
    var input = document.querySelector('[data-search-input]');
    var results = document.querySelector('[data-search-results]');
    if (!palette || !input || !results) return;
    var filtered = [];
    var selected = 0;

    function allPosts() {
      var local = getLocalPosts().map(function (post) {
        return { title: post.title, url: settings.baseurl + '/reader.html?id=' + encodeURIComponent(post.id), date: (post.date || '').slice(0, 10), excerpt: post.excerpt || plainText(post.content).slice(0, 160), tags: post.tags || [], local: true };
      });
      return local.concat(window.BLOG_STATIC_POSTS || []);
    }

    function render(query) {
      var term = String(query || '').trim().toLowerCase();
      filtered = allPosts().filter(function (post) {
        return !term || (post.title + ' ' + (post.excerpt || '') + ' ' + (post.tags || []).join(' ')).toLowerCase().indexOf(term) > -1;
      }).slice(0, 8);
      selected = Math.min(selected, Math.max(0, filtered.length - 1));
      if (!filtered.length) {
        results.innerHTML = '<div class="search-palette__empty"><strong>没有找到相关内容</strong><span>试试其他关键词，或者写一篇新的笔记。</span><a href="' + settings.baseurl + '/studio.html">开始写作 ↗</a></div>';
        return;
      }
      results.innerHTML = '<div class="search-palette__hint">' + (term ? '找到 ' + filtered.length + ' 条相关内容' : '最近更新') + '</div>' + filtered.map(function (post, index) {
        return '<a class="search-result' + (index === selected ? ' is-selected' : '') + '" href="' + escapeHTML(post.url) + '" data-search-result><span class="search-result__icon">↗</span><span><strong>' + escapeHTML(post.title) + '</strong><small>' + escapeHTML(post.excerpt || '阅读这篇笔记') + '</small><span class="search-result__meta">' + escapeHTML(categoryFor(post)) + ' · ' + escapeHTML(post.date || '') + (post.local ? ' · 本机作品' : '') + '</span></span></a>';
      }).join('');
    }

    function open() {
      palette.hidden = false;
      document.body.classList.add('search-open');
      input.value = '';
      selected = 0;
      render('');
      requestAnimationFrame(function () { input.focus(); });
    }

    function close() {
      palette.hidden = true;
      document.body.classList.remove('search-open');
    }

    document.querySelectorAll('[data-search-open]').forEach(function (button) { button.addEventListener('click', open); });
    document.querySelectorAll('[data-search-close]').forEach(function (button) { button.addEventListener('click', close); });
    input.addEventListener('input', function () { selected = 0; render(input.value); });
    input.addEventListener('keydown', function (event) {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        selected = (selected + (event.key === 'ArrowDown' ? 1 : -1) + filtered.length) % Math.max(1, filtered.length);
        render(input.value);
        var active = results.querySelector('.is-selected');
        if (active) active.scrollIntoView({ block: 'nearest' });
      } else if (event.key === 'Enter' && filtered[selected]) {
        window.location.href = filtered[selected].url;
      }
    });
    document.addEventListener('keydown', function (event) {
      var tag = document.activeElement && document.activeElement.tagName;
      var archiveSearch = document.querySelector('[data-archive-search]');
      if (event.key === '/' && archiveSearch && tag !== 'INPUT' && tag !== 'TEXTAREA') {
        event.preventDefault();
        archiveSearch.focus();
        return;
      }
      if (((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') || (event.key === '/' && !archiveSearch && tag !== 'INPUT' && tag !== 'TEXTAREA')) {
        event.preventDefault();
        palette.hidden ? open() : close();
      }
      if (event.key === 'Escape' && !palette.hidden) close();
    });
  }

  function localCard(post, index) {
    var url = settings.baseurl + '/reader.html?id=' + encodeURIComponent(post.id);
    var category = categoryFor(post);
    var cover = safeURL(post.cover, true);
    return '<article class="post-card post-card--local" data-post-card data-local-card data-title="' + escapeHTML(post.title) + '" data-tags="' + escapeHTML((post.tags || []).join(',')) + '" data-category="' + category + '">' +
      '<a class="post-card__visual post-card__visual--' + (index % 4) + '" href="' + escapeHTML(url) + '" tabindex="-1" aria-hidden="true">' + (cover ? '<img src="' + cover + '" alt="">' : '<span class="post-card__visual-label">YOUR LATEST STORY</span><span class="post-card__number">NEW</span><svg viewBox="0 0 64 64" fill="none"><path d="M14 46 46 14M20 14h26v26" stroke="currentColor" stroke-width="1.5"/><circle cx="32" cy="32" r="27" stroke="currentColor" stroke-dasharray="2 5"/></svg>') + '</a>' +
      '<div class="post-card__body"><div class="post-card__meta"><span>' + category + ' · 本机作品</span><time>' + escapeHTML((post.date || '').slice(0, 10).replace(/-/g, '.')) + '</time></div><h3><a href="' + escapeHTML(url) + '">' + escapeHTML(post.title) + '</a></h3><p>' + escapeHTML((post.excerpt || plainText(post.content)).slice(0, 110)) + '</p><div class="post-card__footer"><span>' + readingTime(post.content) + ' 分钟阅读</span><a href="' + escapeHTML(url) + '" aria-label="阅读文章">↗</a></div></div></article>';
  }

  function initHome() {
    var grid = document.querySelector('[data-post-grid]');
    if (!grid) return;
    var staticCards = Array.prototype.slice.call(grid.querySelectorAll('[data-post-card]'));
    var localContainer = document.querySelector('[data-local-posts]');
    var loadButton = document.querySelector('[data-load-more]');
    var empty = document.querySelector('[data-post-empty]');
    var filterButtons = document.querySelectorAll('[data-filter]');
    var activeFilter = 'all';
    var visibleCount = 6;
    var localPosts = getLocalPosts();

    staticCards.forEach(function (card) {
      var category = categoryFor({ title: card.dataset.title, tags: (card.dataset.tags || '').split(',') });
      card.dataset.category = category;
      var label = card.querySelector('[data-post-category]');
      if (label) label.textContent = category;
    });
    document.querySelectorAll('[data-category-for]').forEach(function (label) { label.textContent = categoryFor(label.dataset.categoryFor); });

    if (localPosts.length && localContainer) {
      localContainer.hidden = false;
      localContainer.innerHTML = '<div class="local-posts__heading"><span>FROM YOUR DESK</span><h3>你的新作品</h3><p>已发布到此浏览器 · 可在写作工作台继续编辑</p></div><div class="post-grid">' + localPosts.map(localCard).join('') + '</div>';
    }

    function applyFilter(filter) {
      activeFilter = filter;
      var visible = 0;
      var matched = 0;
      staticCards.forEach(function (card) {
        var matches = filter === 'all' || card.dataset.category === filter;
        if (matches) matched += 1;
        var show = matches && matched <= visibleCount;
        card.classList.toggle('post-card--hidden', !show);
        if (show) visible += 1;
      });
      document.querySelectorAll('[data-local-card]').forEach(function (card) {
        var show = filter === 'all' || card.dataset.category === filter;
        card.classList.toggle('post-card--hidden', !show);
        if (show) visible += 1;
      });
      filterButtons.forEach(function (button) { button.classList.toggle('is-active', button.dataset.filter === filter); });
      var hasMore = matched > visibleCount;
      if (loadButton) loadButton.hidden = !hasMore;
      if (empty) empty.hidden = visible > 0;
    }

    filterButtons.forEach(function (button) {
      button.addEventListener('click', function () { visibleCount = 6; applyFilter(button.dataset.filter); });
    });
    document.querySelectorAll('[data-topic-filter]').forEach(function (button) {
      button.addEventListener('click', function () {
        visibleCount = 6;
        applyFilter(button.dataset.topicFilter);
        document.getElementById('latest').scrollIntoView({ behavior: 'smooth' });
      });
    });
    var reset = document.querySelector('[data-filter-reset]');
    if (reset) reset.addEventListener('click', function () { applyFilter('all'); });
    if (loadButton) loadButton.addEventListener('click', function () { visibleCount += 6; applyFilter(activeFilter); });
    applyFilter('all');
  }

  function initReader() {
    var reader = document.querySelector('[data-local-reader]');
    if (!reader) return;
    var id = new URLSearchParams(window.location.search).get('id');
    var post = getLocalPosts().find(function (item) { return item.id === id; });
    var missing = document.querySelector('[data-reader-missing]');
    if (!post) {
      reader.hidden = true;
      if (missing) missing.hidden = false;
      return;
    }
    document.title = post.title + ' - Lee\'s Blog';
    reader.hidden = false;
    reader.querySelector('[data-reader-title]').textContent = post.title;
    reader.querySelector('[data-reader-date]').textContent = (post.date || '').slice(0, 10);
    reader.querySelector('[data-reader-category]').textContent = categoryFor(post);
    reader.querySelector('[data-reader-time]').textContent = readingTime(post.content) + ' 分钟阅读';
    reader.querySelector('[data-reader-content]').innerHTML = renderMarkdown(post.content);
    reader.querySelector('[data-reader-edit]').href = settings.baseurl + '/studio.html?post=' + encodeURIComponent(post.id);
    var tags = reader.querySelector('[data-reader-tags]');
    tags.innerHTML = (post.tags || []).map(function (tag) { return '<span>#' + escapeHTML(tag) + '</span>'; }).join('');
    var cover = safeURL(post.cover, true);
    if (cover) {
      var image = reader.querySelector('[data-reader-cover]');
      image.src = cover;
      image.alt = post.title;
      image.hidden = false;
    }
  }

  function initArchive() {
    var page = document.querySelector('[data-archive-page]');
    if (!page) return;
    var input = page.querySelector('[data-archive-search]');
    var items = Array.prototype.slice.call(page.querySelectorAll('[data-archive-item]'));
    var sections = Array.prototype.slice.call(page.querySelectorAll('[data-archive-year-section]'));
    var filters = Array.prototype.slice.call(page.querySelectorAll('[data-archive-filter]'));
    var yearLinks = Array.prototype.slice.call(page.querySelectorAll('[data-archive-year-link]'));
    var count = page.querySelector('[data-archive-count]');
    var empty = page.querySelector('[data-archive-empty]');
    var activeFilter = 'all';

    items.forEach(function (item) {
      var category = categoryFor({ title: item.dataset.title, tags: (item.dataset.tags || '').split(',') });
      item.dataset.category = category;
      item.querySelector('[data-archive-category]').textContent = category;
    });

    function applyFilters() {
      var term = input.value.trim().toLowerCase();
      var visible = 0;
      items.forEach(function (item) {
        var categoryMatches = activeFilter === 'all' || item.dataset.category === activeFilter;
        var textMatches = !term || (item.dataset.title + ' ' + item.dataset.tags + ' ' + item.dataset.year + ' ' + item.dataset.category).toLowerCase().indexOf(term) > -1;
        item.hidden = !(categoryMatches && textMatches);
        if (!item.hidden) visible += 1;
      });
      sections.forEach(function (section) {
        section.hidden = !section.querySelector('[data-archive-item]:not([hidden])');
      });
      yearLinks.forEach(function (link) {
        var section = page.querySelector(link.getAttribute('href'));
        link.hidden = !section || section.hidden;
      });
      count.textContent = visible;
      empty.hidden = visible > 0;
      filters.forEach(function (button) { button.classList.toggle('is-active', button.dataset.archiveFilter === activeFilter); });
    }

    input.addEventListener('input', applyFilters);
    filters.forEach(function (button) {
      button.addEventListener('click', function () { activeFilter = button.dataset.archiveFilter; applyFilters(); });
    });
    page.querySelector('[data-archive-reset]').addEventListener('click', function () {
      input.value = '';
      activeFilter = 'all';
      applyFilters();
      input.focus();
    });
    yearLinks.forEach(function (link) {
      link.addEventListener('click', function () {
        yearLinks.forEach(function (item) { item.classList.toggle('is-active', item === link); });
      });
    });

    if ('IntersectionObserver' in window) {
      var observer = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          if (!entry.isIntersecting) return;
          yearLinks.forEach(function (link) { link.classList.toggle('is-active', link.getAttribute('href') === '#' + entry.target.id); });
        });
      }, { rootMargin: '-12% 0px -72% 0px' });
      sections.forEach(function (section) { observer.observe(section); });
    } else if (yearLinks[0]) yearLinks[0].classList.add('is-active');

    var requestedTag = new URLSearchParams(window.location.search).get('tag');
    if (requestedTag) input.value = requestedTag;
    applyFilters();
  }

  function initArticleTools() {
    var progress = document.querySelector('[data-reading-progress]');
    var article = document.querySelector('.layout--article');
    if (progress && article) {
      var update = function () {
        var rect = article.getBoundingClientRect();
        var total = Math.max(1, article.offsetHeight - window.innerHeight);
        var read = Math.min(total, Math.max(0, -rect.top + window.innerHeight * 0.2));
        progress.style.transform = 'scaleX(' + read / total + ')';
      };
      window.addEventListener('scroll', update, { passive: true });
      update();
    }
    document.querySelectorAll('.article__content .highlighter-rouge, .article__content figure.highlight').forEach(function (block) {
      if (block.querySelector('.code-header')) return;
      block.classList.add('modern-code-block');
      var languageMatch = block.className.match(/language-([\w+-]+)/);
      var language = languageMatch ? languageMatch[1] : block.getAttribute('data-lang') || 'code';
      var header = document.createElement('div');
      header.className = 'code-header';
      header.innerHTML = '<span class="code-dots" aria-hidden="true"><i></i><i></i><i></i></span><span class="code-language">' + escapeHTML(language) + '</span><button class="code-copy" type="button" data-code-copy><svg viewBox="0 0 16 16" fill="none" aria-hidden="true"><rect x="5.5" y="5.5" width="8" height="8" rx="1.5" stroke="currentColor"/><path d="M10.5 5.5v-2a1 1 0 0 0-1-1h-6a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2" stroke="currentColor" stroke-linecap="round"/></svg><span data-copy-label>复制</span></button>';
      block.insertBefore(header, block.firstChild);
    });
    document.addEventListener('click', function (event) {
      var button = event.target.closest('[data-code-copy]');
      if (!button) return;
      var block = button.closest('figure, .md-code, .highlighter-rouge');
      var code = block && block.querySelector('code');
      if (!code) return;
      var label = button.querySelector('[data-copy-label]') || button;
      var copied = function () {
        label.textContent = '已复制';
        setTimeout(function () { label.textContent = '复制'; }, 1600);
      };
      var legacyCopy = function () {
        var textarea = document.createElement('textarea');
        textarea.value = code.innerText;
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.select();
        var success = document.execCommand('copy');
        textarea.remove();
        success ? copied() : toast('复制失败，请手动选择代码', 'error');
      };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(code.innerText).then(copied).catch(legacyCopy);
      } else {
        legacyCopy();
      }
    });
  }

  document.querySelectorAll('[data-back-to-top]').forEach(function (button) {
    button.addEventListener('click', function () { window.scrollTo({ top: 0, behavior: 'smooth' }); });
  });

  window.LeeBlog = {
    getLocalPosts: getLocalPosts,
    getDrafts: getDrafts,
    saveDrafts: saveDrafts,
    savePosts: function (posts) { return writeStore(POSTS_KEY, posts); },
    readStore: readStore,
    escapeHTML: escapeHTML,
    safeURL: safeURL,
    plainText: plainText,
    readingTime: readingTime,
    categoryFor: categoryFor,
    renderMarkdown: renderMarkdown,
    toast: toast,
    settings: settings
  };

  initTheme();
  initMenu();
  initSearch();
  initHome();
  initReader();
  initArchive();
  initArticleTools();
})();
