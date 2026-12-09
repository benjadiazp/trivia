// Real positions used ONLY as georeferencing anchors and as test points for the validator.
// Standard site identifications (tells / modern sites); lat, lon in degrees.
export const G = {
  // Levant coast and Phoenicia
  'Sidón': [33.563, 35.371], 'Tiro': [33.271, 35.196], 'Sarepta': [33.457, 35.296], 'Guebal': [34.119, 35.646],
  'Akkó': [32.921, 35.069], 'Dor': [32.617, 34.916], 'Cesarea': [32.500, 34.892], 'Jope': [32.054, 34.752],
  'Asdod': [31.754, 34.663], 'Asquelón': [31.665, 34.546], 'Gaza': [31.504, 34.461], 'Jamnia': [31.867, 34.746],
  'Ecrón': [31.779, 34.850], 'Gat': [31.700, 34.848],
  // Israel / Judah
  'Jerusalén': [31.778, 35.235], 'Belén': [31.705, 35.200], 'Hebrón': [31.524, 35.110], 'Betel': [31.930, 35.221],
  'Jericó': [31.871, 35.444], 'Jericó NT': [31.846, 35.443], 'Siquem': [32.213, 35.282], 'Samaria': [32.276, 35.190],
  'Tirzá': [32.287, 35.343], 'Meguidó': [32.585, 35.185], 'Jocneam': [32.665, 35.110], 'Bet-Seán': [32.504, 35.503],
  'Hazor': [33.017, 35.568], 'Dan': [33.249, 35.652], 'Kinéret': [32.869, 35.540], 'Tiberíades': [32.789, 35.537],
  'Capernaúm': [32.881, 35.575], 'Nazaret': [32.700, 35.297], 'Séforis': [32.753, 35.279], 'Naín': [32.632, 35.348],
  'Afec': [32.105, 34.930], 'Lida': [31.951, 34.888], 'Gezer': [31.859, 34.920], 'Laquis': [31.565, 34.849],
  'Beer-Seba': [31.245, 34.840], 'Arad': [31.281, 35.126], 'En-Guedí': [31.461, 35.392], 'Masada': [31.316, 35.354],
  'Herodión': [31.666, 35.241], 'Qumrán': [31.741, 35.459], 'Gabaón': [31.847, 35.184], 'Siló': [32.055, 35.290],
  'Dotán': [32.420, 35.240], 'Jezreel': [32.557, 35.330], 'Abel-Bet-Maacá': [33.258, 35.580], 'Quedes': [33.112, 35.528],
  // Transjordan
  'Damasco': [33.511, 36.306], 'Cesarea de Filipo': [33.248, 35.694], 'Astarot': [32.815, 36.020], 'Edréi': [32.620, 36.100],
  'Ramot-Galaad': [32.540, 35.990], 'Rabá': [31.954, 35.934], 'Hesbón': [31.802, 35.810], 'Medebá': [31.718, 35.795],
  'Dibón': [31.497, 35.777], 'Aroer': [31.474, 35.810], 'Quir-Haréset': [31.181, 35.703], 'Bosrá': [30.732, 35.606],
  'Maqueronte': [31.542, 35.626], 'Gerasa': [32.281, 35.891], 'Pela': [32.450, 35.616], 'Gadara': [32.656, 35.679],
  'Hipos': [32.779, 35.659], 'Mahanaim': [32.188, 35.682], 'Penuel': [32.183, 35.704],
  // South
  'Ezión-Guéber': [29.550, 34.985], 'Elat': [29.530, 35.005], 'Cadés': [30.620, 34.430], 'Temán': [30.320, 35.480],
  // Syria / Mesopotamia / Persia
  'Hamat': [35.131, 36.757], 'Tadmor': [34.551, 38.269], 'Carquemis': [36.830, 38.014], 'Harán': [36.865, 39.031],
  'Alepo': [36.199, 37.163], 'Arpad': [36.464, 37.102], 'Riblá': [34.553, 36.554], 'Cades del Orontes': [34.557, 36.519],
  'Nínive': [36.360, 43.152], 'Jorsabad': [36.509, 43.229], 'Asur': [35.457, 43.262], 'Cálah': [36.099, 43.329], 'Babilonia': [32.536, 44.421],
  'Ur': [30.962, 46.103], 'Erec': [31.322, 45.636], 'Susa': [32.190, 48.258], 'Ecbátana': [34.799, 48.515],
  'Persépolis': [29.935, 52.891], 'Pasargada': [30.200, 53.180], 'Temá': [27.635, 38.546], 'Mari': [34.550, 40.890],
  'Opis': [33.330, 44.550], 'Seleucia': [33.100, 44.520], 'Hamadán': [34.799, 48.515],
  // Anatolia / Aegean / Europe
  'Sardis': [38.488, 28.040], 'Éfeso': [37.941, 27.342], 'Tarso': [36.918, 34.895], 'Antioquía': [36.202, 36.160],
  'Antioquía de Pisidia': [38.306, 31.189], 'Iconio': [37.871, 32.485], 'Ancira': [39.941, 32.854], 'Troas': [39.751, 26.158],
  'Atenas': [37.972, 23.726], 'Corinto': [37.906, 22.878], 'Esparta': [37.074, 22.430], 'Tesalónica': [40.640, 22.944],
  'Filipos': [41.013, 24.284], 'Pela de Macedonia': [40.758, 22.524], 'Bizancio': [41.008, 28.978], 'Roma': [41.893, 12.483],
  'Siracusa': [37.075, 15.287], 'Cartago': [36.853, 10.323], 'Mileto': [37.530, 27.278], 'Pérgamo': [39.132, 27.184],
  'Lisimaquia': [40.555, 26.730], 'Asón': [39.490, 26.340], 'Adramitio': [39.600, 27.020], 'Tiatira': [38.920, 27.840], 'Filadelfia de Asia': [38.350, 28.520], 'Hierápolis': [37.925, 29.125], 'Mira': [36.259, 29.985], 'Nicomedia': [40.765, 29.918], 'Sinope': [42.026, 35.151], 'Trebisonda': [41.005, 39.730], 'Salamina': [35.180, 33.900],
  'Pafos': [34.760, 32.410], 'Gortina': [35.063, 24.947], 'Cirene': [32.825, 21.858], 'Nicópolis': [39.010, 20.734],
  'Berea': [40.523, 22.204], 'Neápolis': [40.937, 24.413], 'Perga': [36.960, 30.854], 'Derbe': [37.350, 33.360],
  'Listra': [37.580, 32.450], 'Colosas': [37.788, 29.261], 'Laodicea': [37.836, 29.108], 'Esmirna': [38.419, 27.139],
  'Puteoli': [40.835, 14.150], 'Regio': [38.110, 15.680], 'Malta': [35.950, 14.400], 'Brundisio': [40.640, 17.940],
  'Dirraquio': [41.313, 19.446], 'Apolonia': [40.900, 19.430], 'Bitinia Nicea': [40.430, 29.720],
  // Egypt
  'Menfis': [29.849, 31.255], 'Alejandría': [31.198, 29.919], 'Tebas': [25.700, 32.640], 'Pelusio': [31.040, 32.550],
  'Zoán': [30.977, 31.880], 'Siene': [24.088, 32.899], 'On': [30.129, 31.307], 'Tahpanhés': [30.860, 32.220],
};
// Coast and river points: used only as extra anchors on small-scale empire maps.
export const C = {
  'Gibraltar': [36.00, -5.60], 'Cabo Bon': [37.08, 11.04], 'Estrecho de Mesina': [38.25, 15.63], 'Cabo Matapán': [36.38, 22.48],
  'Bósforo': [41.12, 29.07], 'Dardanelos': [40.10, 26.35], 'Desembocadura del Nilo (Damieta)': [31.52, 31.84],
  'Golfo de Áqaba (punta)': [29.53, 35.00], 'Golfo de Suez (punta)': [29.96, 32.55], 'Bab el-Mandeb': [12.60, 43.40],
  'Estrecho de Ormuz': [26.55, 56.30], 'Shatt al-Arab': [29.95, 48.60], 'Golfo de Iskenderun': [36.60, 36.15],
  'Chipre cabo oeste': [35.07, 32.28], 'Chipre cabo este': [35.69, 34.59], 'Creta oeste': [35.35, 23.53], 'Creta este': [35.30, 26.30],
  'Caspio SE (Gorgán)': [36.85, 54.00], 'Caspio NO (Bakú)': [40.40, 49.90], 'Talón de Italia': [39.80, 18.37],
  'Sicilia oeste': [38.00, 12.43], 'Cerdeña sur': [38.90, 8.86], 'Chipre cabo Arnauti': [35.10, 32.28], 'Chipre cabo Andreas': [35.69, 34.58], 'Golfo de Suez (cabeza)': [29.96, 32.55], 'Cabo Malea': [36.44, 23.19], 'Golfo Termaico (cabeza)': [40.63, 22.94], 'Mar Muerto norte': [31.76, 35.55], 'Mar Muerto sur': [31.05, 35.40],
  'Mar de Galilea norte': [32.89, 35.60], 'Mar de Galilea sur': [32.705, 35.575], 'Cabo Carmelo': [32.835, 34.955],
  'Desembocadura del Yarmuk': [32.645, 35.570], 'Desembocadura del Jaboc': [32.100, 35.545], 'Desembocadura del Arnón': [31.460, 35.565],
};
