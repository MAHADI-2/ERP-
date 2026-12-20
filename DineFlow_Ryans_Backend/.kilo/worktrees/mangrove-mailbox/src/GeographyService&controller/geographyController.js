import * as s from "./geographyService.js";

export const listCountries = s.listCountriesController;
export const getCountry = s.getCountryController;
export const createCountry = s.createCountryController;
export const updateCountry = s.updateCountryController;
export const deleteCountry = s.deleteCountryController;

export const listLevels = s.listLevelsController;
export const createLevel = s.createLevelController;
export const updateLevel = s.updateLevelController;
export const deleteLevel = s.deleteLevelController;

export const listUnits = s.listUnitsController;
export const getUnit = s.getUnitController;
export const createUnit = s.createUnitController;
export const updateUnit = s.updateUnitController;
export const deleteUnit = s.deleteUnitController;

export const getTree = s.getTreeController;
export const getAddressFormat = s.getAddressFormatController;

export default s;
