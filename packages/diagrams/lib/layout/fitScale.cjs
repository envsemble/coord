/**
 * How well a diagram fits a window: the zoom it opens at in the viewer's
 * canvas of a 16:9 window.
 */
const fitScale = (d) => Math.min(1600 / d.width, 900 / d.height, 1);

module.exports = { fitScale };
