// Things fade in as they scroll into view, from below on the way down and from above on the way back up.
const items = document.querySelectorAll('.rv');
new Set(items).forEach(e => e.style.setProperty('--from', '1'));
const watch = new IntersectionObserver(list => {
  for (const { target, isIntersecting, boundingClientRect: b, rootBounds } of list) {
    target.classList.toggle('in', isIntersecting);
    if (!isIntersecting && rootBounds) target.style.setProperty('--from', b.top < rootBounds.top ? -1 : 1);
  }
}, { rootMargin: '-6% 0px -8% 0px' });
items.forEach(e => watch.observe(e));
