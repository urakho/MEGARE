export function settingsDraft(state, preview, apply) {
    const original = state.musicVolume;
    return {
        effects: state.effectsEnabled,
        immersion: state.immersionEnabled,
        mobile: state.deviceModeMobile,
        volume: original,
        preview(volume) {
            this.volume = volume;
            preview(volume);
        },
        cancel() { preview(original); },
        save() { apply(this); }
    };
}
