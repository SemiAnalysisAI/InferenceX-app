/** The overlay run query parameter in any case and either alias: PR links write `?unofficialRun=`. */
export const isUnofficialRunParam = (key: string): boolean => /^unofficialruns?$/iu.test(key);
