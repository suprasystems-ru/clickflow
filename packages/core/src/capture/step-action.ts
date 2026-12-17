export type StepAction =
  | 'click'
  | 'auxclick'
  | 'screenshot'
  | 'text'
  | 'input'
  | 'copy'
  | 'paste'
  | 'cut'
  | 'drag'
  | 'navigate'
  | `keydown:${string}`;
