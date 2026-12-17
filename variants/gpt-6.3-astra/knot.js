// Project a stack of circular cross-sections along a trefoil and its three studies.
const [hero, ...studies] = document.querySelectorAll('canvas')
const turn = document.querySelector('figure button')
const reduced = matchMedia('(prefers-reduced-motion: reduce)')
const tau = Math.PI * 2
let angle = 0

function draw(canvas, study = 0) {
  const width = canvas.clientWidth
  const height = canvas.clientHeight
  const ratio = Math.min(devicePixelRatio, 2)
  canvas.width = width * ratio
  canvas.height = height * ratio
  const pen = canvas.getContext('2d')
  const scale = Math.min(width, height) / (study ? 7 : 7.7)
  pen.scale(ratio, ratio)
  pen.translate(width / 2, height / 2)
  pen.scale(scale, scale)
  pen.strokeStyle = getComputedStyle(canvas).color
  pen.lineWidth = study ? 0.055 : 0.016
  const tilt = study ? study * 0.44 : 0.26 + Math.sin(angle) * 0.55
  const spin = study ? -0.4 : -0.32 + angle
  const count = study ? 68 : 490

  function point(t) {
    const x = study ? 2.2 * Math.cos(t) : Math.sin(t) + 2 * Math.sin(2*t)
    const y = study ? 1.7 * Math.sin(t * study) : Math.cos(t) - 2 * Math.cos(2*t)
    const z = 1.32 * Math.sin(3*t)
    const v = y * Math.cos(tilt) - z * Math.sin(tilt)
    return [x * Math.cos(spin) - v * Math.sin(spin),
      x * Math.sin(spin) + v * Math.cos(spin), y * Math.sin(tilt) + z * Math.cos(tilt)]
  }

  for (let i = 0; i < count; i++) {
    const t = tau * i / count
    const [x,y,z] = point(t)
    const [a,b,c] = point(t + 0.001)
    const depth = Math.abs(c-z) / Math.hypot(a-x,b-y,c-z)
    const radius = study ? 0.96 : 0.97 + 0.12 * Math.cos(3*t)
    pen.beginPath()
    pen.ellipse(x, y, radius * depth, radius, Math.atan2(b-y,a-x), 0, tau)
    pen.stroke()
  }
}

function render() {
  draw(hero)
  studies.forEach((canvas, i) => draw(canvas, i + 1))
}
new ResizeObserver(render).observe(hero)
new MutationObserver(render).observe(document.documentElement, {attributeFilter: ['data-theme']})
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', render)
let frame
turn.addEventListener('click', () => {
  cancelAnimationFrame(frame)
  const start = performance.now()
  const from = angle
  function animate(now) {
    const progress = reduced.matches ? 1 : Math.min(1, (now - start) / 850)
    angle = from + tau / 3 * (1 - (1 - progress) ** 4)
    draw(hero)
    if (progress < 1) frame = requestAnimationFrame(animate)
  }
  frame = requestAnimationFrame(animate)
})
