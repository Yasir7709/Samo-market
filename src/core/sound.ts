import { createAudioPlayer, AudioPlayer } from 'expo-audio';

let player: AudioPlayer | null = null;
let last = 0;

/** Short chime for in-app alerts. Never throws. */
export function playChime(loud = false) {
  const now = Date.now();
  if (!loud && now - last < 800) return;
  last = now;
  try {
    if (!player) player = createAudioPlayer(require('../../assets/sounds/chime.wav'));
    player.volume = loud ? 1 : 0.6;
    player.seekTo(0);
    player.play();
  } catch {
    // sound is optional
  }
}
