import { createContext } from 'react';

/**
 * Lets a video in a dialog body report the total seconds it has played, which unlocks a dialog with
 * `watchSecondsToClose`. A video that cannot play reports `Infinity`.
 */
export const ModalPlaybackContext = createContext<(playedSeconds: number) => void>(() => {});
