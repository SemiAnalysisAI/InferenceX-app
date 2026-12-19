/** The overlay run query parameter in any case and either alias: PR links write `?unofficialRun=`. */
export const UNOFFICIAL_RUN_PARAM = /^unofficialruns?$/iu;
export const isUnofficialRunParam = (key: string): boolean => UNOFFICIAL_RUN_PARAM.test(key);
