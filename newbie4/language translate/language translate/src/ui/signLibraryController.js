import { signLearnerInstance } from '../nlp/signLearner.js';
import { SIGN_LEXICON } from '../nlp/signDictionary.js';
import { generateProceduralKeyframes } from '../avatar/proceduralSignGenerator.js';
import { escapeHtml } from './safeHtml.js';
export class SignLibraryController {
  /* ---------------- SIGN LEARNER UI & KNOWLEDGE BASE ---------------- */
  initLearnerUI() {
    if (signLearnerInstance.storageError) this.showNotice('Không đọc được thư viện đã lưu: ' + signLearnerInstance.storageError);
    this.learnerModal = document.getElementById('learner-modal');
    this.learnerModalBtn = document.getElementById('learner-modal-btn');
    this.learnerCloseBtn = document.getElementById('learner-close-btn');
    this.signCountBadge = document.getElementById('sign-count-badge');
    this.teachForm = document.getElementById('teach-sign-form');
    this.teachStatus = document.getElementById('teach-status-message');
    this.signLibraryGrid = document.getElementById('sign-library-grid');
    this.signSearchInput = document.getElementById('sign-search-input');
    this.signFilterLang = document.getElementById('sign-filter-lang');
    this.exportSignsBtn = document.getElementById('btn-export-signs');
    this.importSignsInput = document.getElementById('import-signs-input');

    if (!this.learnerModal) return;

    // Open & Close Modal
    this.learnerModalBtn?.addEventListener('click', () => {
      this.learnerModal.classList.add('open');
      this.renderSignLibrary();
    });

    this.learnerCloseBtn?.addEventListener('click', () => {
      this.learnerModal.classList.remove('open');
    });

    this.learnerModal.addEventListener('click', (e) => {
      if (e.target === this.learnerModal) this.learnerModal.classList.remove('open');
    });

    // Tab Navigation
    document.querySelectorAll('.learner-tab-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.learner-tab-btn').forEach(b => b.classList.remove('active'));
        document.querySelectorAll('.learner-tab-pane').forEach(p => p.classList.remove('active'));
        btn.classList.add('active');
        const tab = btn.getAttribute('data-tab');
        document.getElementById(`tab-${tab}`)?.classList.add('active');
        if (tab === 'library') this.renderSignLibrary();
      });
    });

    // AI Auto-Synthesize Button
    document.getElementById('btn-auto-synthesize')?.addEventListener('click', () => {
      const word = document.getElementById('new-sign-word').value.trim();
      const lang = document.getElementById('new-sign-lang').value;
      if (!word) {
        this.showTeachStatus('Vui lòng nhập từ ngữ trước khi bấm Gợi ý minh họa.', 'error');
        return;
      }
      const synthesized = signLearnerInstance.autoSynthesize(word, lang);
      if (synthesized) {
        document.getElementById('new-sign-template').value = synthesized.config.motion;
        document.getElementById('new-sign-handshape').value = synthesized.config.handshape;
        document.getElementById('new-sign-location').value = synthesized.config.location;
        document.getElementById('new-sign-twohanded').checked = synthesized.config.twoHanded;
        document.getElementById('new-sign-desc').value = synthesized.desc;
        this.showTeachStatus(`✨ Đã gợi ý cử chỉ minh họa chưa kiểm chứng cho từ "${word}". Bấm "Xem Thử" để kiểm tra!`, 'success');
      }
    });

    // Preview on Avatar
    document.getElementById('btn-preview-sign')?.addEventListener('click', () => {
      const word = document.getElementById('new-sign-word').value.trim();
      const lang = document.getElementById('new-sign-lang').value;
      if (!word) {
        this.showTeachStatus('Vui lòng nhập từ ngữ để xem thử.', 'error');
        return;
      }
      const config = {
        handshape: document.getElementById('new-sign-handshape').value,
        location: document.getElementById('new-sign-location').value,
        motion: document.getElementById('new-sign-template').value,
        twoHanded: document.getElementById('new-sign-twohanded').checked,
        nmm: { smile: 0.5 }
      };
      this.playPreviewSign(word, lang, config);
    });

    // Form Submit (Save learned sign)
    this.teachForm?.addEventListener('submit', (e) => {
      e.preventDefault();
      const word = document.getElementById('new-sign-word').value.trim();
      const signLang = document.getElementById('new-sign-lang').value;
      const desc = document.getElementById('new-sign-desc').value.trim();
      const config = {
        handshape: document.getElementById('new-sign-handshape').value,
        location: document.getElementById('new-sign-location').value,
        motion: document.getElementById('new-sign-template').value,
        twoHanded: document.getElementById('new-sign-twohanded').checked,
        nmm: { smile: 0.5 }
      };

      try {
        const entry = signLearnerInstance.teachSign({
          word,
          signLang,
          desc: desc || `Ký hiệu: ${word}`,
          config
        });

        this.showTeachStatus(`✅ Đã lưu ký hiệu "${word}" vào bộ nhớ! Có thể dùng ngay khi nói hoặc gõ.`, 'success');
        this.updateSignCountBadge();
        // Play preview of newly taught sign
        this.playPreviewSign(word, signLang, config);
      } catch (err) {
        this.showTeachStatus(`Lỗi lưu ký hiệu: ${err.message}`, 'error');
      }
    });

    // Search & Filter in Library
    this.signSearchInput?.addEventListener('input', () => this.filterLibrary());
    this.signFilterLang?.addEventListener('change', () => this.filterLibrary());

    // Export JSON
    this.exportSignsBtn?.addEventListener('click', () => {
      const json = signLearnerInstance.exportJson();
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'sign_studio_learned_lexicon.json';
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    });

    // Import JSON
    this.importSignsInput?.addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (!file) return;
      if (file.size > 2 * 1024 * 1024) { this.showNotice('Thư viện tối đa 2 MB.'); return; }
      const reader = new FileReader();
      reader.onload = (event) => {
        try {
          const count = signLearnerInstance.importJson(event.target.result);
          this.showNotice(`Đã nhập thành công ${count} ký hiệu mới!`);
          this.renderSignLibrary();
          this.updateSignCountBadge();
        } catch (err) {
          this.showNotice(`Không nhập được file JSON: ${err.message}`);
        }
      };
      reader.readAsText(file);
    });

    this.updateSignCountBadge();
  }

  renderSignLibrary() {
    if (!this.signLibraryGrid) return;
    this.signLibraryGrid.innerHTML = '';

    // Collect all items: built-in and custom learned
    const items = [];

    // Custom learned
    for (const sign of signLearnerInstance.getAllLearned()) {
      items.push({
        key: sign.key,
        word: sign.word,
        gloss: sign.gloss,
        signLang: sign.signLang || 'vsl',
        desc: sign.desc,
        isCustom: true
      });
    }

    // Built-in
    for (const [key, data] of Object.entries(SIGN_LEXICON)) {
      if (items.some(it => it.key === key)) continue;
      const vslData = data.vsl;
      const aslData = data.asl;
      if (vslData) {
        items.push({
          key,
          word: vslData.gloss?.toLowerCase() || key.toLowerCase(),
          gloss: vslData.gloss || key,
          signLang: 'vsl',
          desc: vslData.desc || '',
          isCustom: false
        });
      }
      if (aslData) {
        items.push({
          key,
          word: aslData.gloss?.toLowerCase() || key.toLowerCase(),
          gloss: aslData.gloss || key,
          signLang: 'asl',
          desc: aslData.desc || '',
          isCustom: false
        });
      }
    }

    this.allLibraryItems = items;
    this.filterLibrary();
  }

  filterLibrary() {
    if (!this.signLibraryGrid || !this.allLibraryItems) return;
    const query = (this.signSearchInput?.value || '').toLowerCase().trim();
    const filter = this.signFilterLang?.value || 'all';

    const filtered = this.allLibraryItems.filter(item => {
      if (filter === 'custom' && !item.isCustom) return false;
      if (filter === 'vsl' && item.signLang !== 'vsl') return false;
      if (filter === 'asl' && item.signLang !== 'asl') return false;
      if (query) {
        const match = item.gloss.toLowerCase().includes(query) ||
                      item.word.toLowerCase().includes(query) ||
                      (item.desc || '').toLowerCase().includes(query);
        if (!match) return false;
      }
      return true;
    });

    if (filtered.length === 0) {
      this.signLibraryGrid.innerHTML = `<div style="grid-column: 1 / -1; text-align: center; color: var(--text-muted); padding: 20px;">Không tìm thấy ký hiệu phù hợp. Bạn có thể tự dạy ký hiệu ở tab bên cạnh!</div>`;
      return;
    }

    this.signLibraryGrid.innerHTML = filtered.map(raw => { const item = Object.fromEntries(Object.entries(raw).map(([k,v]) => [k, typeof v === "string" ? escapeHtml(v) : v])); return `
      <div class="sign-card">
        <div class="sign-card-top">
          <span class="sign-card-flag">${item.signLang === 'vsl' ? '🇻🇳 VSL' : '🇺🇸 ASL'}</span>
          <span class="sign-card-badge ${item.isCustom ? 'custom' : ''}">${item.isCustom ? 'Tự học · chưa kiểm chứng' : 'Minh họa · chưa kiểm chứng'}</span>
        </div>
        <h4 class="sign-card-title">${item.gloss}</h4>
        <p class="sign-card-desc">${item.desc || item.word}</p>
        <div class="sign-card-actions">
          <button class="card-action-btn" data-key="${item.key}" data-lang="${item.signLang}" data-word="${item.word}">▶ Diễn thử</button>
          ${item.isCustom ? `<button class="card-del-btn" data-del="${item.key}" title="Xóa ký hiệu này">✕</button>` : ''}
        </div>
      </div>
    `; }).join('');

    // Attach play & delete handlers
    this.signLibraryGrid.querySelectorAll('.card-action-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const key = btn.getAttribute('data-key');
        const lang = btn.getAttribute('data-lang');
        const word = btn.getAttribute('data-word');
        this.playLibrarySign(key, lang, word);
      });
    });

    this.signLibraryGrid.querySelectorAll('.card-del-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const key = btn.getAttribute('data-del');
        if (confirm(`Bạn có chắc muốn xóa ký hiệu "${key}"?`)) {
          try { signLearnerInstance.deleteSign(key); } catch (error) { this.showNotice(error.message); return; }
          this.renderSignLibrary();
          this.updateSignCountBadge();
        }
      });
    });
  }

  playLibrarySign(key, lang, word) {
    this.useDefaultAvatar();
    this.signEngine.stop();
    this.avatar.applyNeutralRestPose();

    const signData = signLearnerInstance.learnedSigns[key] || SIGN_LEXICON[key]?.[lang] || {};
    const token = {
      id: `${key}_demo`,
      clipKey: key,
      signLang: lang,
      text: word,
      gloss: signData.gloss || key,
      type: 'SIGN',
      duration: signData.duration || 1000,
      nmm: signData.nmm || { smile: 0.4 },
      desc: signData.desc || `Ký hiệu: ${word}`
    };

    this.subtitleSync.setSpeechSubtitles(word, `Diễn thử: ${signData.gloss || key} (${lang.toUpperCase()})`, lang === 'vsl' ? 'Tiếng Việt' : 'English');
    this.playTokens([token]);
  }
}
