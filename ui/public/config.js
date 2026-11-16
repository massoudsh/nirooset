/*
 * Runtime configuration placeholder.
 *
 * The Docker image replaces this file at container start with the addresses
 * produced by the contract deployment step. Outside Docker the file stays
 * empty and the app falls back to Vite's build-time VITE_* variables.
 *
 * Keys mirror the VITE_* names, e.g.:
 *   window.__NIROOSET_CONFIG__ = {
 *     VITE_ENERGY_TOKEN_ADDRESS: "0x...",
 *   };
 */
window.__NIROOSET_CONFIG__ = window.__NIROOSET_CONFIG__ || {};
