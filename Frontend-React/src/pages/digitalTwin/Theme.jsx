import React, { useContext } from 'react';
import { COLORS } from '../constants';
export const TwinTheme = React.createContext(COLORS);
export const useTopologyColors=()=>useContext(TwinTheme);
