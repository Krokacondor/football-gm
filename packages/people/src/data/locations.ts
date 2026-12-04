import type { ClimateId } from './climates.js';

export interface Location { city: string; state?: string; country: string; abbreviation: string; climate: ClimateId; hemisphere: 'N' | 'S' }

const us = (city: string, abbreviation: string, state: string, climate: ClimateId): Location => ({ city, state, country: 'USA', abbreviation, climate, hemisphere: 'N' });
const ca = (city: string, abbreviation: string, state: string, climate: ClimateId): Location => ({ city, state, country: 'Canada', abbreviation, climate, hemisphere: 'N' });
const intl = (city: string, abbreviation: string, country: string, climate: ClimateId, hemisphere: 'N' | 'S' = 'N'): Location => ({ city, country, abbreviation, climate, hemisphere });

/** Places a team can call home: every default city, plus international sites. A hand-entered place needs only a climate type. */
export const LOCATIONS: readonly Location[] = [
  us('Atlanta', 'ATL', 'GA', 'humidSubtropical'), us('Austin', 'AUS', 'TX', 'humidSubtropical'), us('Baltimore', 'BAL', 'MD', 'humidSubtropical'),
  us('Birmingham', 'BHM', 'AL', 'humidSubtropical'), us('Boise', 'BOI', 'ID', 'semiArid'), us('Boston', 'BOS', 'MA', 'humidContinental'),
  us('Buffalo', 'BUF', 'NY', 'humidContinental'), ca('Calgary', 'CGY', 'AB', 'coldContinental'), us('Charlotte', 'CHA', 'NC', 'humidSubtropical'),
  us('Chicago', 'CHI', 'IL', 'humidContinental'), us('Cincinnati', 'CIN', 'OH', 'humidContinental'), us('Cleveland', 'CLE', 'OH', 'humidContinental'),
  us('Columbus', 'CLB', 'OH', 'humidContinental'), us('Dallas', 'DAL', 'TX', 'humidSubtropical'), us('Denver', 'DEN', 'CO', 'semiArid'),
  us('Detroit', 'DET', 'MI', 'humidContinental'), us('El Paso', 'ELP', 'TX', 'hotDesert'), us('Hartford', 'HFD', 'CT', 'humidContinental'),
  us('Honolulu', 'HON', 'HI', 'tropicalSavanna'), us('Houston', 'HOU', 'TX', 'humidSubtropical'), us('Indianapolis', 'IND', 'IN', 'humidContinental'),
  us('Jacksonville', 'JAX', 'FL', 'humidSubtropical'), us('Kansas City', 'KC', 'MO', 'humidContinental'), us('Las Vegas', 'LV', 'NV', 'hotDesert'),
  us('Los Angeles', 'LA', 'CA', 'mediterranean'), us('Louisville', 'LOU', 'KY', 'humidSubtropical'), us('Memphis', 'MEM', 'TN', 'humidSubtropical'),
  us('Miami', 'MIA', 'FL', 'tropicalSavanna'), us('Milwaukee', 'MIL', 'WI', 'humidContinental'), us('Minneapolis', 'MIN', 'MN', 'coldContinental'),
  ca('Montreal', 'MTL', 'QC', 'humidContinental'), us('Nashville', 'NSH', 'TN', 'humidSubtropical'), us('New Orleans', 'NO', 'LA', 'humidSubtropical'),
  us('New York', 'NY', 'NY', 'humidContinental'), us('Oakland', 'OAK', 'CA', 'mediterranean'), us('Oklahoma City', 'OKC', 'OK', 'humidSubtropical'),
  us('Omaha', 'OMA', 'NE', 'humidContinental'), us('Orlando', 'ORL', 'FL', 'humidSubtropical'), us('Philadelphia', 'PHI', 'PA', 'humidContinental'),
  us('Phoenix', 'PHX', 'AZ', 'hotDesert'), us('Pittsburgh', 'PIT', 'PA', 'humidContinental'), us('Portland', 'POR', 'OR', 'marineWestCoast'),
  us('Raleigh', 'RAL', 'NC', 'humidSubtropical'), us('Sacramento', 'SAC', 'CA', 'mediterranean'), us('Salt Lake City', 'SLC', 'UT', 'semiArid'),
  us('San Antonio', 'SA', 'TX', 'humidSubtropical'), us('San Diego', 'SD', 'CA', 'mediterranean'), us('Seattle', 'SEA', 'WA', 'marineWestCoast'),
  us('St. Louis', 'STL', 'MO', 'humidContinental'), us('Tampa', 'TB', 'FL', 'humidSubtropical'), ca('Toronto', 'TOR', 'ON', 'humidContinental'),
  ca('Vancouver', 'VAN', 'BC', 'marineWestCoast'),
  intl('Bergen', 'BGO', 'Norway', 'marineWestCoast'), intl('Oslo', 'OSL', 'Norway', 'coldContinental'), intl('Stockholm', 'STO', 'Sweden', 'coldContinental'),
  intl('Helsinki', 'HEL', 'Finland', 'coldContinental'), intl('Reykjavik', 'REK', 'Iceland', 'subpolarOceanic'), intl('London', 'LON', 'United Kingdom', 'oceanic'),
  intl('Edinburgh', 'EDI', 'United Kingdom', 'oceanic'), intl('Dublin', 'DUB', 'Ireland', 'marineWestCoast'), intl('Paris', 'PAR', 'France', 'oceanic'),
  intl('Amsterdam', 'AMS', 'Netherlands', 'oceanic'), intl('Berlin', 'BER', 'Germany', 'humidContinental'), intl('Munich', 'MUC', 'Germany', 'humidContinental'),
  intl('Frankfurt', 'FRA', 'Germany', 'oceanic'), intl('Vienna', 'VIE', 'Austria', 'humidContinental'), intl('Madrid', 'MAD', 'Spain', 'semiArid'),
  intl('Barcelona', 'BCN', 'Spain', 'mediterranean'), intl('Rome', 'ROM', 'Italy', 'mediterranean'), intl('Mexico City', 'MEX', 'Mexico', 'highland'),
  intl('Monterrey', 'MTY', 'Mexico', 'hotDesert'), intl('Bogotá', 'BOG', 'Colombia', 'highland'), intl('São Paulo', 'SAO', 'Brazil', 'tropicalSavanna', 'S'),
  intl('Tokyo', 'TYO', 'Japan', 'humidSubtropical'), intl('Seoul', 'SEL', 'South Korea', 'humidContinental'), intl('Shanghai', 'SHA', 'China', 'humidSubtropical'),
  intl('Singapore', 'SIN', 'Singapore', 'tropicalRainforest'), intl('Dubai', 'DXB', 'United Arab Emirates', 'hotDesert'),
  intl('Sydney', 'SYD', 'Australia', 'humidSubtropical', 'S'), intl('Melbourne', 'MEL', 'Australia', 'oceanic', 'S'),
  intl('Auckland', 'AKL', 'New Zealand', 'oceanic', 'S'), intl('Cape Town', 'CPT', 'South Africa', 'mediterranean', 'S'),
];
