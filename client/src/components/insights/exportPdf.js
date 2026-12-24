// The PDF library cannot read the oklch() colours Tailwind uses, so the copy it
// draws gets every colour written as rgb first.
const COLORS = ['color', 'backgroundColor', 'borderTopColor', 'borderRightColor', 'borderBottomColor', 'borderLeftColor', 'textDecorationColor', 'fill', 'stroke'];

/** Downloads `element` as a one-page PDF. Anything marked data-no-pdf is left out. */
export async function exportPdf(element, filename) {
  const { default: html2pdf } = await import('html2pdf.js');
  const context = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true });
  const seen = new Map();
  const toRgb = (color) => {
    if (!/^(ok|lab|lch|color)/.test(color)) return color;
    if (!seen.has(color)) {
      context.clearRect(0, 0, 1, 1);
      context.fillStyle = color;
      context.fillRect(0, 0, 1, 1);
      const [r, g, b, a] = context.getImageData(0, 0, 1, 1).data;
      seen.set(color, `rgba(${r}, ${g}, ${b}, ${a / 255})`);
    }
    return seen.get(color);
  };

  const copy = element.cloneNode(true);
  const copies = [copy, ...copy.querySelectorAll('*')];
  [element, ...element.querySelectorAll('*')].forEach((node, index) => {
    const style = getComputedStyle(node);
    COLORS.forEach((name) => { copies[index].style[name] = toRgb(style[name]); });
    copies[index].style.boxShadow = 'none';
    copies[index].style.animation = 'none';
    // The library draws text a little lower, so a tight box would cut it off.
    if (node.classList.contains('truncate')) copies[index].style.overflow = 'visible';
  });
  copy.querySelectorAll('[data-no-pdf]').forEach((node) => node.remove());
  copy.style.width = `${element.offsetWidth}px`;

  // One page as tall as the report, so no chart is cut in two.
  const margin = 24;
  const size = [element.offsetWidth + margin * 2, element.offsetHeight + margin * 2 + 8];
  await html2pdf().set({
    margin,
    filename,
    image: { type: 'jpeg', quality: 0.95 },
    html2canvas: { scale: 2, backgroundColor: '#ffffff', logging: false },
    jsPDF: { unit: 'px', format: size, orientation: size[0] > size[1] ? 'landscape' : 'portrait', hotfixes: ['px_scaling'] },
  }).from(copy).save();
}
