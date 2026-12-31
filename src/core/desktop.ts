import { Platform } from 'react-native';

export const desktopWeb = (width: number) => Platform.OS === 'web' && width >= 1024;
