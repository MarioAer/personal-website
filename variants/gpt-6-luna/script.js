const heroDiagram = document.querySelector('.hero-figure');

if (heroDiagram && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
  heroDiagram.addEventListener('pointermove', (event) => {
    const bounds = heroDiagram.getBoundingClientRect();
    const x = (event.clientX - bounds.left) / bounds.width - 0.5;
    const y = (event.clientY - bounds.top) / bounds.height - 0.5;
    heroDiagram.style.transform = `perspective(900px) rotateY(${x * 2}deg) rotateX(${y * -2}deg)`;
  });
  heroDiagram.addEventListener('pointerleave', () => {
    heroDiagram.style.transform = '';
  });
}
