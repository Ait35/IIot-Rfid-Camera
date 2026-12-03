declare module '@cycjimmy/jsmpeg-player' {
  export interface JSMpegSource {
    socket?: WebSocket | null;
    established: boolean;
    streaming: boolean;
    start(): void;
    destroy(): void;
  }

  export class WSSourceImpl implements JSMpegSource {
    socket: WebSocket | null;
    established: boolean;
    streaming: boolean;
    constructor(url: string, options: Record<string, any>);
    start(): void;
    destroy(): void;
    onOpen(): void;
    onClose(ev?: CloseEvent): void;
  }

  export interface JSMpegPlayerOptions {
    canvas?: HTMLCanvasElement;
    audio?: boolean;
    video?: boolean;
    pauseWhenHidden?: boolean;
    disableGl?: boolean;
    disableWebAssembly?: boolean;
    preserveDrawingBuffer?: boolean;
    reconnectInterval?: number;
    source?: new (url: string, options: Record<string, any>) => JSMpegSource;
    onSourceEstablished?: (source: JSMpegSource) => void;
    onSourceCompleted?: (source: JSMpegSource) => void;
    onVideoDecode?: (decoder: unknown, time: number) => void;
    [key: string]: unknown;
  }

  export class Player {
    source: JSMpegSource;
    paused: boolean;
    destroyed: boolean;
    constructor(url: string, options?: JSMpegPlayerOptions);
    play(): void;
    pause(): void;
    stop(): void;
    destroy(): void;
  }

  const JSMpeg: {
    Player: typeof Player;
    Source: {
      WebSocket: typeof WSSourceImpl;
    };
  };

  export default JSMpeg;
}
