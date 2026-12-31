/* ui.js — أدوات واجهة مشتركة */
(function (global) {
  var UI = {
    $(id) { return document.getElementById(id); },
    esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); },
    toast(msg, ms) {
      var t = document.getElementById('toast');
      if (!t) return;
      t.textContent = msg; t.classList.add('show');
      clearTimeout(t._t); t._t = setTimeout(() => t.classList.remove('show'), ms || 2000);
    },
    modal(html, opts) {
      opts = opts || {};
      var wrap = document.getElementById('modals');
      var el = document.createElement('div');
      el.className = 'modal open';
      el.innerHTML = '<div class="modal-bg" data-close></div>' + html;
      wrap.appendChild(el);
      var close = () => { if (el.parentNode) el.parentNode.removeChild(el); if (opts.onClose) opts.onClose(); };
      el.querySelectorAll('[data-close]').forEach(b => b.onclick = close);
      if (opts.onOpen) opts.onOpen(el);
      return { el: el, close: close };
    },
    confirm(msg) { return window.confirm(msg); },
    el(html) { var d = document.createElement('div'); d.innerHTML = html.trim(); return d.firstElementChild; }
  };
  global.UI = UI;
})(window);
