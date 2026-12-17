export type CardFrameMessage =
  | { clickflowCard: 'size'; width: number; height: number }
  | { clickflowCard: 'move'; dx: number; dy: number }
  | { clickflowCard: 'drop' }
  | { clickflowCard: 'close' };
