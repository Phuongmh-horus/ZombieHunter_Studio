export function revealChoice(button) {
  const strip = button?.parentElement;
  if (!strip || strip.scrollWidth <= strip.clientWidth) return;
  const visible = strip.getBoundingClientRect(), target = button.getBoundingClientRect();
  if (target.left < visible.left) strip.scrollLeft += target.left - visible.left - 4;
  else if (target.right > visible.right) strip.scrollLeft += target.right - visible.right + 4;
}

// Tab lists and radio groups use the same wraparound navigation.
export function moveChoice(event, selector) {
  const { key, currentTarget, target, altKey, ctrlKey, metaKey, shiftKey } = event;
  if (altKey || ctrlKey || metaKey || shiftKey || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(key)) return;
  const buttons = [...currentTarget.querySelectorAll(selector)].filter((button) => !button.disabled);
  const index = buttons.indexOf(target);
  if (index < 0) return;
  const next = key === 'Home' ? 0 : key === 'End' ? buttons.length - 1
    : (index + buttons.length + (key === 'ArrowLeft' ? -1 : 1)) % buttons.length;
  event.preventDefault();
  event.stopPropagation();
  buttons[next].focus({ preventScroll: true });
  buttons[next].click();
  revealChoice(buttons[next]);
}
