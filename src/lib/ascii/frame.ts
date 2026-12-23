export type Cell = Readonly<{ ch: string; tone: 'fg' | 'muted' | 'accent' }>;
export type Frame = readonly (readonly Cell[])[];

// Positive integer dimensions and the width / height of one monospace cell.
export type Grid = Readonly<{ columns: number; rows: number; cellAspect: number }>;
export type Rotation = Readonly<{ pitch: number; yaw: number }>; // radians
export type Scene<State> = (state: State, grid: Grid) => Frame;
export type RenderFrame = <State>(scene: Scene<State>, state: State, grid: Grid) => Frame;
