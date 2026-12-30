(() => {
  const modal = document.querySelector('dialog');
  const shots = [...document.querySelectorAll('[data-photo]')];
  const image = modal.querySelector('img');
  const description = modal.querySelector('p');
  let current = 0;
  function show(n) {
    current = (n + shots.length) % shots.length;
    const source = shots[current].querySelector('img');
    image.src = source.src;
    image.alt = source.alt;
    description.textContent = (current + 1) + ' / ' + shots.length + ' · ' + image.alt;
  }
  shots.forEach((shot,i) => shot.addEventListener('click', event => {
    if (!modal.showModal || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    show(i);
    modal.showModal();
  }));
  if (modal.showModal) {
    if (location.hash === '#screens') {
      history.replaceState(null, '', location.pathname + location.search);
      show(0);
      modal.showModal();
    }
    document.querySelector('a[href="#screens"]')?.addEventListener('click', event => {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      show(0);
      modal.showModal();
    });
  }
  modal.addEventListener('click', e => {
    if (e.target === modal) modal.close();
    if (e.target.dataset.step) show(current + Number(e.target.dataset.step));
  });
  modal.addEventListener('keydown', e => {
    if (e.key === 'ArrowRight') show(current + 1);
    if (e.key === 'ArrowLeft') show(current - 1);
  });
  const back = document.querySelector('[data-back]');
  if (document.referrer && new URL(document.referrer).origin === location.origin &&
      new URL(document.referrer).pathname === '/' && history.length > 1) {
    back.addEventListener('click', event => {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      history.back();
    });
  }
})();
