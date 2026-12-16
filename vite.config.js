import { loadEnv } from 'vite';

export default ({ mode }) => {
  const { PORT = 3001 } = loadEnv(mode, process.cwd(), '');
  const proxy = { '/api': 'http://127.0.0.1:' + PORT };
  return { server: { proxy }, preview: { proxy } };
};
