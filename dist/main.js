const field = document.querySelector('#field');
const trail = document.querySelector('#trail');
const gallery = document.querySelector('#poster-days');
const archiveLink = field?.querySelector('.site-nav a');
const dialog = document.querySelector('#preview');
const previewContent = dialog.querySelector('.preview-content');
const previewTitle = dialog.querySelector('#preview-title');
const previewImage = dialog.querySelector('img');
const previewVideo = dialog.querySelector('video');
const previewHandle = dialog.querySelector('.preview-handle');
const previewUncredited = dialog.querySelector('.preview-uncredited');
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');

let lastPoint;
let nextPoster = 0;
let pauseTrailUntil = 0;
let previewTrigger;
const trailFades = new WeakMap();
const trailImages = new Map();

function homeLinkAt(event) {
  return document.elementsFromPoint(event.clientX, event.clientY)
    .find((element) => element.matches('.field .site-nav a, .field .intro a'));
}

function posterImage(poster, loading) {
  const image = new Image();
  image.alt = '';
  image.width = poster.width;
  image.height = poster.height;
  image.loading = loading;
  image.decoding = 'async';
  image.draggable = false;
  image.src = poster.image.replace('assets/works/', 'assets/thumbnails/');
  return image;
}

async function loadHomeTrail(onImageReady) {
  const queue = posters.values();
  async function loadImages() {
    for (const poster of queue) {
      const image = posterImage(poster, 'eager');
      try {
        await image.decode();
      } catch {
        const retry = new URL(image.src);
        retry.searchParams.set('retry', '1');
        image.src = retry.href;
        await image.decode();
      }
      trailImages.set(poster, image);
      onImageReady?.();
    }
  }
  await Promise.all(Array.from({ length: 8 }, loadImages));
}

function posterButton(poster, className, image = posterImage(poster, 'lazy')) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = className;
  const action = poster.video ? 'Открыть видео' : 'Открыть постер';
  const author = poster.author ? ` @${poster.author}` : '';
  const version = poster.number ? `, работа ${poster.number}` : '';
  button.setAttribute('aria-label', `${action}${author}${version}`);

  button.append(image);
  button.addEventListener('click', (event) => {
    const link = className === 'trail-poster' && homeLinkAt(event);
    if (link) {
      dismissTrail();
      link.click();
      return;
    }
    openPreview(poster, button);
  });
  return button;
}

function openPreview(poster, button) {
  previewTrigger = gallery?.contains(button) ? button : archiveLink;
  previewContent.style.setProperty('--preview-ratio', poster.width / poster.height);
  previewTitle.textContent = `День ${poster.day}`;
  previewImage.hidden = Boolean(poster.video);
  previewVideo.hidden = !poster.video;
  if (poster.video) {
    previewVideo.poster = poster.image;
    previewVideo.muted = true;
    previewVideo.src = poster.video;
  } else {
    previewImage.alt = poster.author ? `Постер @${poster.author}` : 'Постер';
    previewImage.src = poster.image;
  }
  previewHandle.hidden = !poster.author;
  previewUncredited.hidden = Boolean(poster.author);
  if (poster.author) {
    previewHandle.href = `https://t.me/${poster.author}`;
    previewHandle.textContent = `@${poster.author}`;
  }
  dialog.showModal();
  // Apply the starting styles before changing the visibility state.
  void previewContent.offsetWidth;
  dialog.classList.add('is-visible');
  if (poster.video) {
    previewVideo.play().catch(() => {});
  }
  dismissTrail();
}

function closePreview() {
  if (!dialog.open || !dialog.classList.contains('is-visible')) return;
  dialog.classList.remove('is-visible');
  if (reduceMotion.matches) {
    dialog.close();
    return;
  }
  const transitions = previewContent.getAnimations();
  Promise.allSettled(transitions.map((animation) => animation.finished)).then(() => dialog.close());
}

function showTrailPoster(poster, from, to) {
  const image = trailImages.get(poster);
  if (!image || image.isConnected) return;

  const previous = trail.lastElementChild;
  if (previous && !previous.inert) {
    if (reduceMotion.matches) previous.remove();
    else fadeTrailPoster(previous, 540, 1000);
  }

  const button = posterButton(poster, 'trail-poster', image);
  button.tabIndex = -1;
  button.style.left = `${to.x}px`;
  button.style.top = `${to.y}px`;
  trail.append(button);

  if (reduceMotion.matches) return;
  // The reference trail advances after a distance threshold and eases toward the pointer.
  button.animate([
    { transform: `translate(calc(-50% + ${(from.x - to.x) * .6}px), calc(-50% + ${(from.y - to.y) * .6}px))` },
    { transform: 'translate(-50%, -50%)' },
  ], { duration: 310, easing: 'cubic-bezier(.15,.82,.22,1)' });
  if (trail.childElementCount > 12) trail.firstElementChild.remove();
}

function fadeTrailPoster(button, delay, duration) {
  let start = { opacity: 1, scale: 1 };
  const previousFade = trailFades.get(button);
  if (previousFade) {
    const { opacity, scale } = getComputedStyle(button);
    start = { opacity, scale: scale === 'none' ? 1 : scale };
    previousFade.cancel();
  }
  const fade = button.animate([
    start,
    { opacity: 0, scale: .58 },
  ], { delay, duration, easing: 'cubic-bezier(.42,0,.47,1)', fill: 'forwards' });
  trailFades.set(button, fade);
  fade.onfinish = () => button.remove();
}

function dismissTrail() {
  lastPoint = undefined;
  if (!trail) return;
  if (reduceMotion.matches) {
    trail.replaceChildren();
    return;
  }
  for (const button of trail.children) {
    if (button.inert) continue;
    button.inert = true;
    fadeTrailPoster(button, 0, 360);
  }
}

function addArchiveMagnets(groups) {
  const radius = 112;
  const layouts = [...groups].map((group) => ({
    group,
    direction: group.parentElement.matches(':nth-child(even)') ? -1 : 1,
    dots: [...group.children].map((dot) => ({
      dot,
      x: parseFloat(dot.style.left) / 100,
      y: parseFloat(dot.style.top) / 100,
    })),
  }));
  let pointer;
  let frame = 0;
  let moving = new Set();

  function updateMagnets() {
    frame = 0;
    const pulls = [];
    if (pointer && !dialog.open && !reduceMotion.matches) {
      for (const { group, direction, dots } of layouts) {
        const bounds = group.getBoundingClientRect();
        if (pointer.y < bounds.top - radius || pointer.y > bounds.bottom + radius) continue;

        for (const { dot, x, y } of dots) {
          const dx = pointer.x - (bounds.left + bounds.width * (direction < 0 ? 1 - x : x));
          const dy = pointer.y - (bounds.top + bounds.height * y);
          const distance = Math.hypot(dx, dy);
          if (distance >= radius) continue;
          const pull = .55 * (1 - distance / radius);
          pulls.push({ dot, x: dx * pull * direction, y: dy * pull });
        }
      }
    }

    const next = new Set();
    for (const { dot, x, y } of pulls) {
      dot.style.setProperty('--pull-x', `${x}px`);
      dot.style.setProperty('--pull-y', `${y}px`);
      dot.classList.add('is-pulled');
      next.add(dot);
    }
    for (const dot of moving) {
      if (next.has(dot)) continue;
      dot.classList.remove('is-pulled');
      dot.style.removeProperty('--pull-x');
      dot.style.removeProperty('--pull-y');
    }
    moving = next;
  }

  function scheduleMagnets() {
    if (!frame && (pointer || moving.size)) frame = requestAnimationFrame(updateMagnets);
  }

  function clearPointer() {
    pointer = undefined;
    scheduleMagnets();
  }

  document.addEventListener('pointermove', (event) => {
    if (event.pointerType === 'touch' || reduceMotion.matches || dialog.open) return;
    pointer = { x: event.clientX, y: event.clientY };
    scheduleMagnets();
  }, { passive: true });
  document.documentElement.addEventListener('pointerleave', clearPointer);
  window.addEventListener('blur', clearPointer);
  window.addEventListener('scroll', scheduleMagnets, { passive: true });
  window.addEventListener('resize', scheduleMagnets);
  dialog.addEventListener('focusin', clearPointer);
  reduceMotion.addEventListener('change', clearPointer);
}

if (gallery) {
  const dayRail = document.querySelector('.day-rail');
  const backToTop = document.querySelector('.back-to-top');
  const dayStops = [];
  const dotLayouts = [
    [[5, 6, 'gray'], [19, 4, 'paper'], [4, 25, 'paper'], [95, 31, 'green'], [94, 34, 'paper'], [5, 67, 'gray'], [96, 83, 'green']],
    [[94, 9, 'paper'], [3, 29, 'green'], [7, 45, 'gray'], [96, 61, 'gray'], [2, 83, 'paper'], [4, 88, 'green']],
    [[7, 13, 'green'], [95, 22, 'gray'], [96, 42, 'paper'], [4, 65, 'gray'], [92, 89, 'green']],
    [[3, 17, 'gray'], [5, 16, 'green'], [93, 37, 'paper'], [6, 55, 'green'], [97, 77, 'gray'], [8, 92, 'paper']],
    [[95, 8, 'green'], [6, 28, 'paper'], [97, 47, 'gray'], [94, 53, 'paper'], [3, 73, 'gray']],
    [[8, 9, 'paper'], [94, 20, 'gray'], [3, 41, 'green'], [95, 62, 'paper'], [6, 83, 'gray'], [8, 86, 'paper']],
    [[4, 12, 'green'], [93, 24, 'paper'], [6, 49, 'gray'], [97, 71, 'green'], [94, 93, 'gray']],
  ];
  const dayGrids = new Map();
  for (const poster of posters) {
    if (!dayGrids.has(poster.day)) {
      const day = document.createElement('section');
      day.className = 'poster-day';

      const heading = document.createElement('h2');
      heading.textContent = `день ${poster.day}`;
      heading.id = `day-${poster.day}`;
      heading.tabIndex = -1;

      const dayMark = document.createElement('a');
      dayMark.href = `#${heading.id}`;
      dayMark.dataset.day = `День ${poster.day}`;
      dayMark.setAttribute('aria-label', dayMark.dataset.day);
      dayRail.append(dayMark);
      dayStops.push({ heading, link: dayMark });

      const dots = document.createElement('div');
      dots.className = 'archive-dots';
      dots.setAttribute('aria-hidden', 'true');
      for (const [left, top, tone] of dotLayouts[(poster.day - 1) % dotLayouts.length]) {
        const dot = document.createElement('span');
        dot.style.left = `${left}%`;
        dot.style.top = `${top}%`;
        dot.dataset.tone = tone;
        dots.append(dot);
      }

      const grid = document.createElement('div');
      grid.className = 'poster-grid';
      day.append(dots, heading, grid);
      gallery.append(day);
      dayGrids.set(poster.day, grid);
    }
    dayGrids.get(poster.day).append(posterButton(poster, 'poster'));
  }

  let activeDayLink;
  let dayUpdate = 0;
  function updateActiveDay() {
    dayUpdate = 0;
    const firstDay = dayStops[0]?.heading.parentElement;
    if (backToTop && firstDay) backToTop.inert = firstDay.getBoundingClientRect().bottom > 0;
    const readingLine = window.innerHeight * .35;
    const atBottom = window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2;
    const stop = atBottom ? dayStops.at(-1) :
      dayStops.findLast(({ heading }) => heading.getBoundingClientRect().top <= readingLine) ?? dayStops[0];
    if (!stop || stop.link === activeDayLink) return;
    activeDayLink?.removeAttribute('aria-current');
    stop.link.setAttribute('aria-current', 'location');
    activeDayLink = stop.link;
  }

  function scheduleDayUpdate() {
    if (!dayUpdate) dayUpdate = requestAnimationFrame(updateActiveDay);
  }

  window.addEventListener('scroll', scheduleDayUpdate, { passive: true });
  window.addEventListener('resize', scheduleDayUpdate);
  updateActiveDay();
  addArchiveMagnets(gallery.querySelectorAll('.archive-dots'));
}

if (field) {
  const touchCanvas = field.querySelector('.touch-canvas');
  let touchGesture;

  field.addEventListener('pointerdown', (event) => {
    if (event.pointerType !== 'touch' || !event.isPrimary || dialog.open || !touchCanvas) return;
    if (!event.target.closest('.touch-canvas, .trail-poster')) return;
    touchGesture = { id: event.pointerId, x: event.clientX, y: event.clientY, drawing: false };
    lastPoint = undefined;
  });

  field.addEventListener('pointermove', (event) => {
    if (!posters.length || dialog.open || performance.now() < pauseTrailUntil) return;
    const isTouch = event.pointerType === 'touch';
    const overTrail = event.target.closest('.trail-poster');
    if ((isTouch || overTrail) && homeLinkAt(event)) {
      dismissTrail();
      return;
    }
    if (isTouch) {
      if (touchGesture?.id !== event.pointerId) return;
      const { left, right, top, bottom } = touchCanvas.getBoundingClientRect();
      if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) return;
      if (!touchGesture.drawing) {
        if (Math.hypot(event.clientX - touchGesture.x, event.clientY - touchGesture.y) < 14) return;
        touchGesture.drawing = true;
        field.setPointerCapture(event.pointerId);
      }
    } else if (reduceMotion.matches || event.target.closest('a')) {
      return;
    }

    const bounds = field.getBoundingClientRect();
    const point = { x: event.clientX - bounds.left, y: event.clientY - bounds.top };
    if (!lastPoint) lastPoint = { x: point.x - 85, y: point.y };
    if (Math.hypot(point.x - lastPoint.x, point.y - lastPoint.y) < (isTouch ? 46 : 82)) return;
    showTrailPoster(posters[nextPoster], lastPoint, point);
    lastPoint = point;
    nextPoster = (nextPoster + 1) % posters.length;
  });

  function finishDrawing(event) {
    if (touchGesture?.id !== event.pointerId) return;
    touchGesture = undefined;
    lastPoint = undefined;
  }

  field.addEventListener('pointerup', finishDrawing);
  field.addEventListener('pointercancel', finishDrawing);

  for (const link of field.querySelectorAll('a')) {
    link.addEventListener('pointerenter', dismissTrail);
    link.addEventListener('focus', dismissTrail);
  }

  field.addEventListener('pointerleave', (event) => {
    if (event.pointerType !== 'touch') dismissTrail();
  });
  reduceMotion.addEventListener('change', () => { trail.replaceChildren(); });
}

dialog.querySelector('.close').addEventListener('click', closePreview);
dialog.addEventListener('click', (event) => {
  if (event.target === dialog) closePreview();
});
dialog.addEventListener('cancel', (event) => {
  event.preventDefault();
  closePreview();
});
dialog.addEventListener('close', () => {
  if (previewVideo.hasAttribute('src')) {
    previewVideo.pause();
    previewVideo.removeAttribute('src');
    previewVideo.load();
  }
  pauseTrailUntil = performance.now() + 180;
  previewTrigger?.focus({ preventScroll: true });
});
