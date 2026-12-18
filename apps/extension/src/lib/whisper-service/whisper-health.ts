export interface WhisperHealth {
  status: 'healthy' | 'loading' | 'unhealthy' | 'offline';
  model_loaded?: boolean;
  compute_type?: string;
  device?: string;
  model_path?: string;
}
