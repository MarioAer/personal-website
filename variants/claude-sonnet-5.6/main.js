const toggle = document.querySelector('.toggle');
const list = document.querySelector('.principles');

if (toggle instanceof HTMLButtonElement && list) {
  toggle.hidden = false;
  toggle.addEventListener('click', () => {
    const compact = list.classList.toggle('compact');
    toggle.setAttribute('aria-pressed', String(compact));
  });
}
