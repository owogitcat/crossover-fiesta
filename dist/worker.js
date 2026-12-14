// Static site: every request is answered from the built assets.
export default {
  async fetch(request, env) {
    return env.ASSETS.fetch(request);
  },
};
