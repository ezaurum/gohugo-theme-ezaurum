// Fuzzy search over the chips on a terms page. Hangul is compared by jamo, so
// half-typed syllables, initial consonants (ㅇㄱㄹㅈ) and small typos all match.
(() => {
    const CHO = [...'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ'];
    const JUNG = [...'ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ'];
    const JONG = ['', ...'ㄱㄲㄳㄴㄵㄶㄷㄹㄺㄻㄼㄽㄾㄿㅀㅁㅂㅄㅅㅆㅇㅈㅊㅋㅌㅍㅎ'];
    const SPLIT = {
        ㄳ: 'ㄱㅅ', ㄵ: 'ㄴㅈ', ㄶ: 'ㄴㅎ', ㄺ: 'ㄹㄱ', ㄻ: 'ㄹㅁ', ㄼ: 'ㄹㅂ', ㄽ: 'ㄹㅅ', ㄾ: 'ㄹㅌ', ㄿ: 'ㄹㅍ', ㅀ: 'ㄹㅎ', ㅄ: 'ㅂㅅ',
        ㅘ: 'ㅗㅏ', ㅙ: 'ㅗㅐ', ㅚ: 'ㅗㅣ', ㅝ: 'ㅜㅓ', ㅞ: 'ㅜㅔ', ㅟ: 'ㅜㅣ', ㅢ: 'ㅡㅣ',
    };
    const split = c => SPLIT[c] || c;
    const syllable = c => {
        const n = c.charCodeAt(0) - 0xac00;
        return n >= 0 && n < 11172 ? n : -1;
    };

    const normalize = s => s.normalize('NFC').toLowerCase().replace(/[\s\-_.,/·:'"()[\]]+/g, '');
    const toJamo = s => [...s].map(c => {
        const n = syllable(c);
        return n < 0 ? split(c) : CHO[Math.floor(n / 588)] + split(JUNG[Math.floor(n % 588 / 28)]) + split(JONG[n % 28]);
    }).join('');
    const toInitials = s => [...s].map(c => {
        const n = syllable(c);
        return n < 0 ? c : CHO[Math.floor(n / 588)];
    }).join('');

    // 0 same, 1 prefix, 2 inside, -1 none
    const contains = (text, q) => {
        const i = text.indexOf(q);
        return i < 0 ? -1 : i > 0 ? 2 : text.length === q.length ? 0 : 1;
    };

    // Letters skipped when q's letters appear in order from the start of text, or -1
    const skipped = (text, q) => {
        if (text[0] !== q[0]) return -1;
        let at = -1;
        for (const c of q) {
            at = text.indexOf(c, at + 1);
            if (at < 0) return -1;
        }
        return at + 1 - q.length;
    };

    // Fewest edits that turn q into some part of text
    const typos = (text, q) => {
        let row = new Array(text.length + 1).fill(0);
        for (let i = 1; i <= q.length; i++) {
            const next = [i];
            for (let j = 1; j <= text.length; j++) {
                next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (q[i - 1] === text[j - 1] ? 0 : 1));
            }
            row = next;
        }
        return Math.min(...row);
    };

    // Lower is better, -1 is no match
    const score = (term, q) => {
        if (q.initials) return contains(term.initials, q.jamo);
        const text = contains(term.text, q.text);
        if (text >= 0) return text;
        const jamo = contains(term.jamo, q.jamo);
        if (jamo >= 0) return 3 + jamo;
        if (q.jamo.length < 3) return -1;
        const gap = skipped(term.jamo, q.jamo);
        return gap >= 0 && gap <= q.jamo.length ? 10 + gap : -1;
    };

    const search = (terms, input) => {
        const text = normalize(input);
        const q = { text, jamo: toJamo(text), initials: /^[ㄱ-ㅎ]+$/.test(text) };
        const rank = fn => terms.map(term => [fn(term), term])
            .filter(([s]) => s >= 0).sort((a, b) => a[0] - b[0]).map(([, term]) => term);
        const found = rank(term => score(term, q));
        const allowed = Math.min(3, Math.floor(q.jamo.length / 4));
        if (found.length || q.initials || !allowed) return found;
        return rank(term => {
            const n = typos(term.jamo, q.jamo);
            return n <= allowed ? n * 100 + Math.abs(term.jamo.length - q.jamo.length) : -1;
        });
    };

    const box = document.querySelector('.term-search');
    const list = document.querySelector('.chips');
    const status = document.querySelector('.page-desc');
    if (!box || !list || !status) return;
    const total = status.textContent;
    const terms = [...list.children].map(li => {
        const text = normalize(li.querySelector('.name').textContent);
        return { li, text, jamo: toJamo(text), initials: toInitials(text) };
    });

    const update = () => {
        const on = normalize(box.value) !== '';
        const found = on ? search(terms, box.value) : terms;
        list.replaceChildren(...found.map(term => term.li));
        status.textContent = !on ? total : found.length ? `${total} 중 ${found.length}개` : '맞는 태그가 없습니다';
        // Keep the query in the URL so that Back returns to the same results
        const url = new URL(location.href);
        if (on) url.searchParams.set('q', box.value); else url.searchParams.delete('q');
        try { history.replaceState(history.state, '', url); } catch { /* browsers limit the call rate */ }
    };

    box.hidden = false;
    box.value = new URLSearchParams(location.search).get('q') || '';
    if (box.value) update();
    box.addEventListener('input', update);
    box.addEventListener('keydown', e => {
        if (e.key !== 'Enter' || e.isComposing || !normalize(box.value)) return;
        list.querySelector('a')?.click();
    });
})();
