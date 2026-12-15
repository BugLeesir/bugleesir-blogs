(function () {
  'use strict';

  function boot() {
    if (!window.LeeBlog) return;
    var root = document.querySelector('[data-studio]');
    if (!root) return;

    var Blog = window.LeeBlog;
    var titleInput = root.querySelector('[data-title]');
    var contentInput = root.querySelector('[data-content]');
    var excerptInput = root.querySelector('[data-excerpt]');
    var tagsInput = root.querySelector('[data-tags]');
    var coverURLInput = root.querySelector('[data-cover-url]');
    var saveState = root.querySelector('[data-save-state] span');
    var current;
    var saveTimer;
    var activeMediaType = 'image';
    var uploadedMedia = '';
    var uploadedMediaName = '';

    function uid() {
      return 'post-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7);
    }

    function blankDraft() {
      var now = new Date().toISOString();
      return { id: uid(), title: '', content: '', excerpt: '', tags: [], cover: '', status: 'draft', createdAt: now, updatedAt: now, hasChanges: false };
    }

    function loadInitial() {
      var params = new URLSearchParams(window.location.search);
      var postID = params.get('post');
      var draftID = params.get('draft');
      var drafts = Blog.getDrafts();
      if (postID) {
        current = drafts.find(function (draft) { return draft.id === postID; });
        if (!current) {
          var published = Blog.getLocalPosts().find(function (post) { return post.id === postID; });
          if (published) {
            current = Object.assign(blankDraft(), published);
            drafts.unshift(current);
            Blog.saveDrafts(drafts);
          }
        }
      } else if (draftID) {
        current = drafts.find(function (draft) { return draft.id === draftID; });
      }
      if (!current) current = drafts[0] || blankDraft();
      if (!drafts.some(function (draft) { return draft.id === current.id; })) {
        drafts.unshift(current);
        Blog.saveDrafts(drafts);
      }
    }

    function formatDate(date, withTime) {
      var value = new Date(date || Date.now());
      return new Intl.DateTimeFormat('zh-CN', withTime ? { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false } : { year: 'numeric', month: '2-digit', day: '2-digit' }).format(value);
    }

    function resizeTitle() {
      titleInput.style.height = 'auto';
      titleInput.style.height = Math.max(64, titleInput.scrollHeight) + 'px';
    }

    function syncInputs() {
      titleInput.value = current.title || '';
      contentInput.value = current.content || '';
      excerptInput.value = current.excerpt || '';
      tagsInput.value = (current.tags || []).join(', ');
      coverURLInput.value = current.cover || '';
      root.querySelector('[data-document-date]').textContent = formatDate(current.createdAt);
      updateCoverSettings();
      resizeTitle();
      updatePreview();
      renderDrafts();
      window.history.replaceState({}, '', window.location.pathname + '?draft=' + encodeURIComponent(current.id));
    }

    function save() {
      clearTimeout(saveTimer);
      saveState.textContent = '正在保存…';
      saveTimer = setTimeout(function () {
        current.updatedAt = new Date().toISOString();
        var drafts = Blog.getDrafts();
        var index = drafts.findIndex(function (draft) { return draft.id === current.id; });
        if (index > -1) drafts[index] = current;
        else drafts.unshift(current);
        if (Blog.saveDrafts(drafts)) saveState.textContent = '已保存 · ' + formatDate(current.updatedAt, true).split(' ').pop();
        renderDrafts();
      }, 320);
    }

    function changed(field) {
      if (current.status === 'published') current.hasChanges = true;
      if (field === 'title') resizeTitle();
      updatePreview();
      save();
    }

    function parsedTags() {
      return tagsInput.value.split(/[,，]/).map(function (tag) { return tag.trim().replace(/^#/, ''); }).filter(Boolean).slice(0, 5);
    }

    function currentExcerpt() {
      return (current.excerpt || Blog.plainText(current.content).slice(0, 120)).trim();
    }

    function updatePreview() {
      var title = current.title.trim();
      root.querySelector('[data-preview-title]').textContent = title || '你的文章标题';
      root.querySelector('[data-preview-date]').textContent = formatDate(current.date || Date.now());
      root.querySelector('[data-preview-time]').textContent = Blog.readingTime(current.content) + ' 分钟阅读';
      root.querySelector('[data-preview-category]').textContent = Blog.categoryFor({ title: title, tags: current.tags });
      var excerpt = root.querySelector('[data-preview-excerpt]');
      excerpt.textContent = currentExcerpt();
      excerpt.hidden = !currentExcerpt();
      root.querySelector('[data-preview-tags]').innerHTML = (current.tags || []).map(function (tag) { return '<span>#' + Blog.escapeHTML(tag) + '</span>'; }).join('');
      root.querySelector('[data-preview-content]').innerHTML = current.content.trim() ? Blog.renderMarkdown(current.content) : '<p class="preview-placeholder">文章预览会显示在这里。<br>在左侧输入内容，让想法慢慢成形。</p>';
      var cover = Blog.safeURL(current.cover, true);
      var previewCover = root.querySelector('[data-preview-cover]');
      previewCover.hidden = !cover;
      if (cover) previewCover.src = cover;
      var count = Blog.plainText(current.content).replace(/\s/g, '').length;
      root.querySelector('[data-word-count]').textContent = count.toLocaleString('zh-CN') + ' 字';
      root.querySelector('[data-read-time]').textContent = '约 ' + Blog.readingTime(current.content) + ' 分钟';
      root.querySelector('[data-meta-summary]').textContent = [(current.tags || []).length + ' 个标签', current.cover ? '已设封面' : '未设封面'].join(' · ');
    }

    function updateCoverSettings() {
      var cover = Blog.safeURL(current.cover, true);
      var image = root.querySelector('[data-settings-cover]');
      var placeholder = root.querySelector('[data-cover-placeholder]');
      image.hidden = !cover;
      placeholder.hidden = !!cover;
      if (cover) image.src = cover;
    }

    function closeModal(modal) {
      if (!modal) return;
      modal.hidden = true;
      document.body.classList.remove('studio-modal-open');
    }

    function openModal(selector, focusSelector) {
      root.querySelectorAll('.studio-modal').forEach(function (modal) { modal.hidden = true; });
      var modal = root.querySelector(selector);
      if (!modal) return;
      modal.hidden = false;
      document.body.classList.add('studio-modal-open');
      if (focusSelector) setTimeout(function () { modal.querySelector(focusSelector).focus(); }, 40);
    }

    function renderDrafts() {
      var drafts = Blog.getDrafts().sort(function (a, b) { return new Date(b.updatedAt) - new Date(a.updatedAt); });
      var published = Blog.getLocalPosts();
      root.querySelector('[data-draft-count]').textContent = drafts.length;
      root.querySelector('[data-draft-list]').innerHTML = drafts.map(function (draft) {
        var isPublished = published.some(function (post) { return post.id === draft.id; });
        var state = draft.hasChanges ? '有未发布更新' : isPublished ? '已发布' : '草稿';
        return '<article class="draft-item' + (draft.id === current.id ? ' is-current' : '') + '"><button type="button" class="draft-item__open" data-open-draft="' + draft.id + '"><span class="draft-item__icon">' + (isPublished ? 'P' : 'D') + '</span><span><strong>' + Blog.escapeHTML(draft.title || '未命名文章') + '</strong><small>' + formatDate(draft.updatedAt, true) + ' · ' + state + '</small><p>' + Blog.escapeHTML(Blog.plainText(draft.content).slice(0, 65) || '还没有正文内容') + '</p></span></button><button class="draft-item__delete" type="button" data-delete-draft="' + draft.id + '" aria-label="删除草稿" title="删除草稿"><svg viewBox="0 0 20 20" fill="none"><path d="M4 6h12M8 3h4l1 3H7l1-3Zm-3 3 1 11h8l1-11M8 9v5m4-5v5" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg></button></article>';
      }).join('');
    }

    function createDraft() {
      current = blankDraft();
      var drafts = Blog.getDrafts();
      drafts.unshift(current);
      Blog.saveDrafts(drafts);
      syncInputs();
      closeModal(root.querySelector('[data-drafts-modal]'));
      titleInput.focus();
      Blog.toast('新的草稿已创建');
    }

    function insertText(before, after, placeholder) {
      var start = contentInput.selectionStart;
      var end = contentInput.selectionEnd;
      var selected = contentInput.value.slice(start, end) || placeholder || '';
      contentInput.focus();
      contentInput.setRangeText(before + selected + (after || ''), start, end, 'end');
      var selectStart = start + before.length;
      contentInput.setSelectionRange(selectStart, selectStart + selected.length);
      current.content = contentInput.value;
      changed('content');
    }

    function prefixLines(prefix) {
      var start = contentInput.selectionStart;
      var end = contentInput.selectionEnd;
      var value = contentInput.value;
      var lineStart = value.lastIndexOf('\n', start - 1) + 1;
      var lineEndIndex = value.indexOf('\n', end);
      var lineEnd = lineEndIndex === -1 ? value.length : lineEndIndex;
      var block = value.slice(lineStart, lineEnd);
      var replacement = block.split('\n').map(function (line) { return prefix + line; }).join('\n');
      contentInput.setRangeText(replacement, lineStart, lineEnd, 'select');
      current.content = contentInput.value;
      changed('content');
    }

    function format(type) {
      if (type === 'bold') insertText('**', '**', '加粗文字');
      if (type === 'italic') insertText('*', '*', '斜体文字');
      if (type === 'strikethrough') insertText('~~', '~~', '删除线');
      if (type === 'heading') prefixLines('## ');
      if (type === 'quote') prefixLines('> ');
      if (type === 'list') prefixLines('- ');
      if (type === 'code') {
        var selected = contentInput.value.slice(contentInput.selectionStart, contentInput.selectionEnd);
        selected.indexOf('\n') > -1 ? insertText('\n```text\n', '\n```\n', '输入代码') : insertText('`', '`', 'code');
      }
      if (type === 'link') insertText('[', '](https://example.com)', '链接文字');
    }

    function fileToDataURL(file) {
      return new Promise(function (resolve, reject) {
        var reader = new FileReader();
        reader.onload = function () { resolve(reader.result); };
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });
    }

    function processImage(file) {
      return fileToDataURL(file).then(function (source) {
        return new Promise(function (resolve, reject) {
          var image = new Image();
          image.onload = function () {
            var max = 1600;
            var scale = Math.min(1, max / Math.max(image.width, image.height));
            var canvas = document.createElement('canvas');
            canvas.width = Math.max(1, Math.round(image.width * scale));
            canvas.height = Math.max(1, Math.round(image.height * scale));
            canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
            resolve(canvas.toDataURL('image/webp', 0.84));
          };
          image.onerror = reject;
          image.src = source;
        });
      });
    }

    function processFile(file, type) {
      if (type === 'image') {
        if (!/^image\//.test(file.type)) return Promise.reject(new Error('请选择图片文件'));
        if (file.size > 10 * 1024 * 1024) return Promise.reject(new Error('图片超过 10 MB，请压缩后再上传'));
        return processImage(file);
      }
      if (!new RegExp('^' + type + '/').test(file.type)) return Promise.reject(new Error('请选择正确的媒体文件'));
      if (file.size > 3 * 1024 * 1024) return Promise.reject(new Error('音视频文件建议不超过 3 MB；更大的文件请使用 URL'));
      return fileToDataURL(file);
    }

    function mediaMarkdown(type, source, label) {
      var name = (label || uploadedMediaName || (type === 'image' ? '图片' : type === 'video' ? '视频' : type === 'audio' ? '音频' : '在线视频')).replace(/[\]\[\n\r()]/g, '');
      if (type === 'image') return '\n![' + name + '](' + source + ')\n';
      return '\n@' + type + '[' + name + '](' + source + ')\n';
    }

    function insertMedia(source) {
      var syntax = mediaMarkdown(activeMediaType, source, root.querySelector('[data-media-alt]').value.trim());
      insertText(syntax, '', '');
      closeModal(root.querySelector('[data-media-modal]'));
      uploadedMedia = '';
      uploadedMediaName = '';
      Blog.toast('媒体已插入文章');
    }

    function insertFile(file, type) {
      processFile(file, type).then(function (source) {
        uploadedMediaName = file.name.replace(/\.[^.]+$/, '');
        insertMedia(source);
      }).catch(function (error) { Blog.toast(error.message || '文件处理失败，请尝试使用媒体 URL', 'error'); });
    }

    function openMedia(type) {
      activeMediaType = type;
      uploadedMedia = '';
      uploadedMediaName = '';
      var names = { image: '插入图片', video: '插入视频', audio: '插入音频', embed: '嵌入在线视频' };
      var accepts = { image: 'image/*', video: 'video/*', audio: 'audio/*', embed: '' };
      var hints = { image: '图片将自动压缩，原图建议小于 10 MB', video: '视频建议小于 3 MB，更大文件请使用 URL', audio: '音频建议小于 3 MB，更大文件请使用 URL', embed: '支持 Bilibili 视频页和 YouTube 链接' };
      root.querySelector('[data-media-title]').textContent = names[type];
      root.querySelector('[data-media-url]').value = '';
      root.querySelector('[data-media-alt]').value = '';
      root.querySelector('[data-media-url]').placeholder = type === 'embed' ? 'https://www.bilibili.com/video/BV…' : 'https://example.com/' + type + '…';
      root.querySelector('[data-media-file]').accept = accepts[type];
      root.querySelector('[data-media-file]').value = '';
      root.querySelector('[data-media-file-hint]').textContent = hints[type];
      root.querySelector('[data-media-upload]').hidden = type === 'embed';
      root.querySelector('[data-media-divider]').hidden = type === 'embed';
      root.querySelector('[data-media-hint]').textContent = type === 'embed' ? '链接会在预览中转换为安全嵌入播放器。' : type === 'image' ? '也支持在编辑区直接粘贴或拖放图片。' : '媒体保存在当前浏览器；正式发布时建议使用稳定的媒体外链。';
      openModal('[data-media-modal]', '[data-media-url]');
    }

    function markdownFile() {
      var now = new Date();
      var date = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0') + '-' + String(now.getDate()).padStart(2, '0');
      var safeTitle = (current.title.trim() || 'untitled').replace(/[\\/:*?"<>|]/g, '-').replace(/\s+/g, '-').slice(0, 70);
      var lines = ['---', 'layout: article', 'title: ' + JSON.stringify(current.title.trim()), 'date: ' + now.toISOString()];
      if (current.tags.length) lines.push('tags: ' + JSON.stringify(current.tags));
      if (current.cover) lines.push('cover: ' + JSON.stringify(current.cover));
      if (current.excerpt) lines.push('excerpt: ' + JSON.stringify(current.excerpt));
      lines.push('---', '', current.content.trim(), '');
      return { filename: date + '-' + safeTitle + '.md', content: lines.join('\n') };
    }

    function exportMarkdown() {
      if (!current.title.trim()) { Blog.toast('先为文章写一个标题', 'error'); titleInput.focus(); return; }
      var file = markdownFile();
      var blob = new Blob([file.content], { type: 'text/markdown;charset=utf-8' });
      var url = URL.createObjectURL(blob);
      var link = document.createElement('a');
      link.href = url;
      link.download = file.filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
      Blog.toast('Markdown 已导出，可放入 _posts 目录');
    }

    function publish() {
      if (!current.title.trim()) { Blog.toast('发布前，请先填写文章标题', 'error'); titleInput.focus(); return; }
      if (!current.content.trim()) { Blog.toast('正文还是空的，先写一点内容吧', 'error'); contentInput.focus(); return; }
      var now = new Date().toISOString();
      current.date = current.date || now;
      current.publishedAt = current.publishedAt || now;
      current.updatedAt = now;
      current.status = 'published';
      current.hasChanges = false;
      current.excerpt = currentExcerpt();
      var posts = Blog.getLocalPosts().filter(function (post) { return post.id !== current.id; });
      posts.unshift(Object.assign({}, current));
      if (!Blog.savePosts(posts)) return;
      save();
      renderDrafts();
      var link = root.querySelector('[data-published-link]');
      link.href = Blog.settings.baseurl + '/reader.html?id=' + encodeURIComponent(current.id);
      openModal('[data-publish-modal]');
    }

    function submitGithub() {
      if (!Blog.settings.repository) { Blog.toast('尚未配置 GitHub 仓库，请下载 Markdown 提交', 'error'); return; }
      var file = markdownFile();
      var url = 'https://github.com/' + Blog.settings.repository + '/new/' + (Blog.settings.branch || 'master') + '/_posts?filename=' + encodeURIComponent(file.filename);
      window.open(url, '_blank', 'noopener,noreferrer');
      var done = function () { Blog.toast('内容已复制，请在 GitHub 编辑器中粘贴并提交'); };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(file.content).then(done).catch(function () { fallbackCopy(file.content); done(); });
      else { fallbackCopy(file.content); done(); }
    }

    function fallbackCopy(text) {
      var textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      textarea.remove();
    }

    titleInput.addEventListener('input', function () { current.title = titleInput.value; changed('title'); });
    contentInput.addEventListener('input', function () { current.content = contentInput.value; changed('content'); });
    excerptInput.addEventListener('input', function () { current.excerpt = excerptInput.value; changed('excerpt'); });
    tagsInput.addEventListener('input', function () { current.tags = parsedTags(); changed('tags'); });
    coverURLInput.addEventListener('input', function () { current.cover = coverURLInput.value.trim(); updateCoverSettings(); changed('cover'); });

    root.querySelectorAll('[data-format]').forEach(function (button) { button.addEventListener('click', function () { format(button.dataset.format); }); });
    root.querySelectorAll('[data-media]').forEach(function (button) { button.addEventListener('click', function () { openMedia(button.dataset.media); }); });
    root.querySelectorAll('[data-new-draft]').forEach(function (button) { button.addEventListener('click', createDraft); });
    root.querySelectorAll('[data-export]').forEach(function (button) { button.addEventListener('click', exportMarkdown); });
    root.querySelector('[data-publish]').addEventListener('click', publish);
    root.querySelector('[data-github-submit]').addEventListener('click', submitGithub);
    root.querySelector('[data-drafts-open]').addEventListener('click', function () { renderDrafts(); openModal('[data-drafts-modal]'); });
    root.querySelector('[data-settings-open]').addEventListener('click', function () { openModal('[data-settings-modal]'); });
    root.querySelectorAll('[data-modal-close]').forEach(function (button) { button.addEventListener('click', function () { closeModal(button.closest('.studio-modal')); }); });

    root.querySelector('[data-draft-list]').addEventListener('click', function (event) {
      var open = event.target.closest('[data-open-draft]');
      var remove = event.target.closest('[data-delete-draft]');
      if (open) {
        var next = Blog.getDrafts().find(function (draft) { return draft.id === open.dataset.openDraft; });
        if (next) { current = next; syncInputs(); closeModal(root.querySelector('[data-drafts-modal]')); }
      }
      if (remove) {
        var draft = Blog.getDrafts().find(function (item) { return item.id === remove.dataset.deleteDraft; });
        if (!draft || !window.confirm('确定删除草稿“' + (draft.title || '未命名文章') + '”吗？此操作不会删除已发布的本机文章。')) return;
        var drafts = Blog.getDrafts().filter(function (item) { return item.id !== draft.id; });
        Blog.saveDrafts(drafts);
        if (current.id === draft.id) { current = drafts[0] || blankDraft(); if (!drafts.length) Blog.saveDrafts([current]); }
        syncInputs();
        Blog.toast('草稿已删除');
      }
    });

    root.querySelector('[data-cover-input]').addEventListener('change', function (event) {
      var file = event.target.files[0];
      if (!file) return;
      processFile(file, 'image').then(function (source) {
        current.cover = source;
        coverURLInput.value = source;
        updateCoverSettings();
        changed('cover');
        Blog.toast('封面已压缩并添加');
      }).catch(function (error) { Blog.toast(error.message || '封面上传失败', 'error'); });
    });
    root.querySelector('[data-cover-remove]').addEventListener('click', function () {
      current.cover = '';
      coverURLInput.value = '';
      updateCoverSettings();
      changed('cover');
    });

    root.querySelector('[data-media-file]').addEventListener('change', function (event) {
      var file = event.target.files[0];
      if (!file) return;
      root.querySelector('[data-media-file-hint]').textContent = '正在处理 ' + file.name + '…';
      processFile(file, activeMediaType).then(function (source) {
        uploadedMedia = source;
        uploadedMediaName = file.name.replace(/\.[^.]+$/, '');
        root.querySelector('[data-media-alt]').value = uploadedMediaName;
        root.querySelector('[data-media-file-hint]').textContent = file.name + ' · 已准备好插入';
      }).catch(function (error) {
        root.querySelector('[data-media-file-hint]').textContent = error.message || '文件处理失败';
        Blog.toast(error.message || '文件处理失败', 'error');
      });
    });
    root.querySelector('[data-media-insert]').addEventListener('click', function () {
      var source = root.querySelector('[data-media-url]').value.trim() || uploadedMedia;
      if (!source) { Blog.toast('请上传文件或填写媒体 URL', 'error'); return; }
      if (!Blog.safeURL(source, true)) { Blog.toast('请输入有效的 http(s) 媒体地址', 'error'); return; }
      insertMedia(source);
    });

    contentInput.addEventListener('keydown', function (event) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'b') { event.preventDefault(); format('bold'); }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'i') { event.preventDefault(); format('italic'); }
      if (event.key === 'Tab') { event.preventDefault(); insertText('  ', '', ''); }
    });
    document.addEventListener('keydown', function (event) {
      if (!root.isConnected) return;
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') { event.preventDefault(); exportMarkdown(); }
      if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') { event.preventDefault(); publish(); }
      if (event.key === 'Escape') root.querySelectorAll('.studio-modal:not([hidden])').forEach(closeModal);
    });

    contentInput.addEventListener('paste', function (event) {
      var file = Array.prototype.find.call(event.clipboardData.files, function (item) { return /^image\//.test(item.type); });
      if (file) { event.preventDefault(); insertFile(file, 'image'); }
    });
    ['dragenter', 'dragover'].forEach(function (name) {
      contentInput.addEventListener(name, function (event) { event.preventDefault(); root.classList.add('is-dragging'); });
    });
    ['dragleave', 'drop'].forEach(function (name) {
      contentInput.addEventListener(name, function (event) { event.preventDefault(); root.classList.remove('is-dragging'); });
    });
    contentInput.addEventListener('drop', function (event) {
      var file = event.dataTransfer.files[0];
      if (!file) return;
      var type = file.type.split('/')[0];
      if (['image', 'video', 'audio'].indexOf(type) === -1) { Blog.toast('支持图片、视频和音频文件', 'error'); return; }
      insertFile(file, type);
    });

    root.querySelector('[data-focus-mode]').addEventListener('click', function () {
      root.classList.toggle('is-focus');
      Blog.toast(root.classList.contains('is-focus') ? '已进入专注模式' : '已退出专注模式');
    });
    root.querySelectorAll('[data-studio-tab]').forEach(function (button) {
      button.addEventListener('click', function () {
        root.dataset.mobileView = button.dataset.studioTab;
        root.querySelectorAll('[data-studio-tab]').forEach(function (tab) { tab.classList.toggle('is-active', tab === button); });
      });
    });

    loadInitial();
    syncInputs();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
