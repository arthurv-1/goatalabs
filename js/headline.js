// The big word on the start page: green GOATA first, then red WOATA, for the same time each. The letters turn out and leave,
// then the next word comes in with the same straightening it does when the page loads.
const word = document.querySelector('.str'), STAY = { GOATA: 4500, WOATA: 4500 }, LEAVE = 420;
let now = 'GOATA', seen = true, timer = 0;

const later = (fn, ms) => { clearTimeout(timer); timer = setTimeout(fn, ms); };
function swap() {
  if (!seen || document.hidden) return; // picked up again by wake()
  word.classList.add('off'); dispatchEvent(new CustomEvent('walkword', { detail: now === 'GOATA' ? 'WOATA' : 'GOATA' })); // the man changes his walk too
  later(() => {
    now = now === 'GOATA' ? 'WOATA' : 'GOATA'; word.classList.remove('off'); word.classList.add('next'); word.classList.toggle('woata', now === 'WOATA');
    // New letters, so the animation starts from the beginning.
    [...word.children].forEach((old, i) => { const e = old.cloneNode(); e.textContent = now[i]; old.replaceWith(e); });
    later(swap, STAY[now]);
  }, LEAVE);
}
const wake = () => { if (seen && !document.hidden && !word.classList.contains('off')) later(swap, STAY[now]); };

if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
  new IntersectionObserver(e => { seen = e.at(-1).isIntersecting; wake(); }).observe(word);
  document.addEventListener('visibilitychange', wake);
}
