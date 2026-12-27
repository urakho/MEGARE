export function bindDialogKeys(target, current, close, version, capturingKey = () => false) {
    function handleKey(event) {
        const dialog = current();
        if (!dialog) {
            if (event.altKey && event.code === 'KeyV' && !event.repeat &&
                !event.target?.matches?.('input, textarea, select, [contenteditable]')) {
                event.preventDefault();
                event.stopPropagation();
                version();
            }
            return;
        }
        if (event.key !== 'Escape' && capturingKey(event.target)) return;
        if (event.key !== 'Escape' && event.key !== 'Tab' && !(event.altKey && event.code === 'KeyV')) return;
        event.stopPropagation();
        if (event.key === 'Escape') {
            event.preventDefault();
            if (!event.repeat) close();
        } else if (event.key === 'Tab') {
            const items = [...dialog.querySelectorAll('button, input, select, a[href], [tabindex="0"]')]
                .filter(item => item.getClientRects().length && !item.disabled);
            if (!items.length) return;
            event.preventDefault();
            const index = items.indexOf(target.activeElement);
            const step = event.shiftKey ? -1 : 1;
            items[(index + step + items.length) % items.length].focus();
        }
    }
    const options = { capture: true };
    target.addEventListener('keydown', handleKey, options);
    return () => target.removeEventListener('keydown', handleKey, options);
}
