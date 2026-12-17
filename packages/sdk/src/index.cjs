// CommonJS wrapper for @verifyflux/sdk
module.exports = {
  async load() {
    return await import('./index.js');
  }
};
