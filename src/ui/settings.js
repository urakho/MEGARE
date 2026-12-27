import { readKeyBindings } from '../key-bindings.js';

export function settingsDraft(state, preview, apply) {
    const original = state.musicVolume;
    return {
        effects: state.effectsEnabled,
        immersion: state.immersionEnabled,
        fullscreen: state.autoFullscreen === true,
        shake: state.screenShake || 'normal',
        mobile: state.deviceModeMobile,
        bindings: { ...(state.keyBindings || readKeyBindings(null)), secondary: { ...state.keyBindings?.secondary } },
        volume: original,
        preview(volume) {
            this.volume = volume;
            preview(volume);
        },
        cancel() { preview(original); },
        save() { apply(this); }
    };
}
