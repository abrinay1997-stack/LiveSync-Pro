
import React, { useState } from 'react';
import { AppState, Tab } from '../types';
import { Thermometer, Droplets, Mountain, Wind, MapPin, CloudRain, AlertTriangle, Clock, Moon, Ear, Volume2, Loader2, Compass, Info, CalendarClock, Users } from 'lucide-react';
import { HelpTrigger, HelpTopicKey } from './HelpSystem';
import { DEFAULT_BACKGROUND_NOISE_DBA } from '../utils/physics/acoustics';
import { meteorologicalToStageWindDirection, DEFAULT_STAGE_AZIMUTH_DEG } from '../utils/physics/atmospheric';
import { openMeteoUrl, weatherPatchFromOpenMeteo } from '../lib/weather';

interface Props {
  state: AppState;
  onChange: (updates: Partial<AppState>) => void;
  activeTab: Tab;
  setActiveTab: (t: Tab) => void;
  onOpenHelp: (topic: HelpTopicKey) => void;
}

const StyledInput = (props: React.InputHTMLAttributes<HTMLInputElement>) => (
  <input 
    {...props}
    className={`w-full bg-black/20 border border-white/10 text-slate-200 text-sm rounded-xl px-4 py-3.5 outline-none transition-all duration-300 focus:border-cyan-500/50 focus:bg-slate-900/60 focus:shadow-[0_0_20px_rgba(6,182,212,0.1)] placeholder:text-slate-600 hover:border-white/20 hover:bg-black/30 ${props.className}`}
  />
);

const ControlCard = ({ label, icon, children, helpTopic, onOpenHelp }: { label: string, icon: React.ReactNode, children?: React.ReactNode, helpTopic?: HelpTopicKey, onOpenHelp?: (t: HelpTopicKey) => void }) => (
  <div className="space-y-2.5 relative">
    <div className="flex items-center justify-between">
        <label className="flex items-center gap-2 text-[10px] uppercase tracking-widest font-bold text-slate-500 pl-1">
        {icon} {label}
        </label>
        {helpTopic && onOpenHelp && <HelpTrigger topic={helpTopic} onOpen={onOpenHelp} className="w-4 h-4" />}
    </div>
    {children}
  </div>
);

export const EnvironmentalControls: React.FC<Props> = ({ state, onChange, activeTab, setActiveTab, onOpenHelp }) => {
  const [loadingWeather, setLoadingWeather] = useState(false);
  const [forecast, setForecast] = useState<{ times: string[], temps: number[] } | null>(null);

  const fetchLocalWeather = () => {
    setLoadingWeather(true);
    if (!navigator.geolocation) {
      alert("La geolocalización no es soportada por tu navegador.");
      setLoadingWeather(false);
      return;
    }

    navigator.geolocation.getCurrentPosition(
      async (position) => {
        const lat = position.coords.latitude;
        const lon = position.coords.longitude;
        
        try {
          // Open-Meteo API (Free, No Key Required)
          // We ask for temp, humidity, wind speed, wind direction, and elevation (provided by API logic)
          // PLUS hourly forecast for drift prediction
          const response = await fetch(openMeteoUrl(lat, lon));
          const data = await response.json();

          // Temperatura, humedad, viento (media → windSpeed; ráfaga → windGustMs), dirección y altitud. Unidades comprobadas en lib/weather.ts.
          if (data.current) onChange(weatherPatchFromOpenMeteo(data, state.stageAzimuthDeg ?? DEFAULT_STAGE_AZIMUTH_DEG));

          if (data.hourly) {
              setForecast({
                  times: data.hourly.time,
                  temps: data.hourly.temperature_2m
              });
          }

        } catch (error) {
          console.error("Weather API Error:", error);
          alert("Error al conectar con el servicio de clima.");
        } finally {
          setLoadingWeather(false);
        }
      },
      (error) => {
        console.error("Geolocation Error:", error);
        let msg = "Error desconocido al obtener ubicación.";
        // GeolocationPositionError codes: 1 = PERMISSION_DENIED, 2 = POSITION_UNAVAILABLE, 3 = TIMEOUT
        switch(error.code) {
            case 1: 
                msg = "Permiso de ubicación denegado. Por favor habilítalo en la configuración de tu navegador."; 
                break;
            case 2: 
                msg = "La información de ubicación no está disponible."; 
                break;
            case 3: 
                msg = "Se agotó el tiempo de espera para obtener la ubicación."; 
                break;
            default: 
                msg = `Error de ubicación: ${error.message}`;
        }
        alert(msg);
        setLoadingWeather(false);
      }
    );
  };

  return (
    <div className="w-full">
      {/* Tabs - High End Glassmorphism */}
      <div className="flex p-1.5 bg-slate-950/40 rounded-2xl mb-8 border border-white/10 backdrop-blur-xl shadow-lg">
        {[
          { id: Tab.BASIC, label: 'Básico', icon: <CloudRain size={14} /> }, 
          { id: Tab.ADVANCED, label: 'Viento / Avanzado', icon: <Wind size={14} /> }, 
          { id: Tab.VENUE, label: 'Recinto', icon: <MapPin size={14} /> }
        ].map((tab) => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`flex-1 flex items-center justify-center gap-2 py-3 text-[10px] md:text-xs font-bold uppercase tracking-widest rounded-xl transition-all duration-300 ${
              activeTab === tab.id 
                ? 'bg-cyan-500/10 text-cyan-400 border border-cyan-500/20 shadow-[0_0_15px_rgba(6,182,212,0.1)]' 
                : 'text-slate-500 hover:text-slate-300 hover:bg-white/5'
            }`}
          >
            {tab.icon} {tab.label}
          </button>
        ))}
      </div>

      <div className="animate-in fade-in duration-500">
        {activeTab === Tab.BASIC && (
          <div className="space-y-6">
             {/* API Fetch Button */}
             <div className="flex justify-end">
                <button 
                  onClick={fetchLocalWeather}
                  disabled={loadingWeather}
                  className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-wider text-cyan-400 bg-cyan-500/10 hover:bg-cyan-500/20 border border-cyan-500/20 px-4 py-2 rounded-lg transition-all"
                >
                  {loadingWeather ? <Loader2 size={14} className="animate-spin"/> : <Compass size={14} />}
                  Detectar Clima Local & Altitud
                </button>
             </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
              <ControlCard label="Temperatura EN SITIO (°C)" icon={<Thermometer size={14} className="text-orange-400" />}>
                <StyledInput
                  type="number"
                  step="0.5"
                  value={state.temperature}
                  onChange={(e) => {
                     const newTemp = parseFloat(e.target.value);
                     const updateShowtime = state.showtimeTemperature === state.temperature;
                     onChange({
                         temperature: newTemp,
                         showtimeTemperature: updateShowtime ? newTemp : state.showtimeTemperature
                     });
                  }}
                />
              </ControlCard>
              <ControlCard label="Humedad (%)" icon={<Droplets size={14} className="text-blue-400" />} helpTopic="ENV_HUMIDITY" onOpenHelp={onOpenHelp}>
                <StyledInput
                  type="number"
                  min="0" max="100"
                  step="1"
                  value={state.humidity}
                  onChange={(e) => onChange({ humidity: parseFloat(e.target.value) })}
                />
              </ControlCard>
              <ControlCard label="Altitud Geográfica" icon={<Mountain size={14} className="text-purple-400" />}>
                <div className="flex gap-3">
                  <StyledInput
                    type="number"
                    step="1"
                    value={state.altitude}
                    onChange={(e) => onChange({ altitude: parseFloat(e.target.value) })}
                  />
                  <select
                    value={state.altitudeUnit}
                    onChange={(e) => onChange({ altitudeUnit: e.target.value as any })}
                    className="bg-black/20 border border-white/10 text-slate-400 rounded-xl px-4 text-xs outline-none focus:border-cyan-500/50 hover:border-white/20 hover:bg-black/30 transition-all"
                  >
                    <option value="m">m</option>
                    <option value="ft">ft</option>
                  </select>
                </div>
              </ControlCard>
            </div>

            {/* IMPORTANT USER NOTE */}
             <div className="bg-slate-900/40 border border-slate-800 rounded-xl p-4 flex gap-3 items-start">
                <Info size={16} className="text-slate-500 mt-0.5 shrink-0"/>
                <div className="text-xs text-slate-400 leading-relaxed">
                  <strong className="text-slate-300 block mb-1">Nota de Ingeniería:</strong>
                  Ingrese la temperatura medida <strong>EN EL LUGAR (FOH)</strong>. El sistema ya no resta automáticamente la altitud (Lapse Rate).
                  <br/>
                  <span className="text-slate-500 italic">La altitud se usa ahora exclusivamente para calcular la presión barométrica y su impacto en la absorción de HF.</span>
                </div>
             </div>
          </div>
        )}

        {activeTab === Tab.ADVANCED && (
          <div className="space-y-8">
             <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                <ControlCard label="Viento: velocidad media (m/s)" icon={<Wind size={14} className="text-emerald-400" />} helpTopic="ENV_WIND" onOpenHelp={onOpenHelp}>
                  <StyledInput
                    type="number"
                    step="0.1"
                    value={state.windSpeed}
                    onChange={(e) => onChange({ windSpeed: parseFloat(e.target.value) })}
                  />
                  <p className="text-[10px] text-slate-500 mt-2">Corrige el tiempo de vuelo del sonido (retardos, torres) y la refracción.</p>
                </ControlCard>
                <ControlCard label="Viento: ráfaga de diseño (m/s)" icon={<Wind size={14} className="text-emerald-400" />}>
                  <StyledInput
                    type="number"
                    step="0.1"
                    min="0"
                    value={state.windGustMs ?? 0}
                    onChange={(e) => onChange({ windGustMs: parseFloat(e.target.value) })}
                  />
                  <p className="text-[10px] text-slate-500 mt-2">
                    Carga de viento del rigging y límites de operación. 0 = sin dato: se usa la velocidad media como ráfaga (la ráfaga real suele ser 1.5–2 veces mayor).
                    «Detectar Clima» la rellena con la ráfaga del modelo a 10 m: un array más alto o un terreno abierto reciben más viento.
                  </p>
                </ControlCard>
                <ControlCard label="Dirección hacia la que sopla (° rel. escenario)" icon={<MapPin size={14} className="text-emerald-400" />}>
                  <StyledInput
                    type="number"
                    step="5"
                    min="0"
                    max="359"
                    value={state.windDirection}
                    onChange={(e) => {
                      const v = parseFloat(e.target.value);
                      // Un valor manual sustituye al convertido desde la API.
                      onChange({ windDirection: Number.isFinite(v) ? ((v % 360) + 360) % 360 : 0, windFromBearingDeg: undefined });
                    }}
                  />
                  <p className="text-[10px] text-slate-500 mt-2">
                    0° = hacia el público (a favor) · 90° = hacia la derecha mirando desde el escenario · 180° = hacia el escenario (en contra).
                    Solo cuenta la componente a lo largo de cada trayecto; en interior no se aplica.
                    {state.windFromBearingDeg !== undefined && ` Desde la API: viento del ${state.windFromBearingDeg.toFixed(0)}° (meteorológico).`}
                  </p>
                </ControlCard>
                <ControlCard label="Azimut del Escenario (° desde el norte)" icon={<Compass size={14} className="text-emerald-400" />}>
                  <StyledInput
                    type="number"
                    step="5"
                    min="0"
                    max="359"
                    placeholder={`${DEFAULT_STAGE_AZIMUTH_DEG} (supuesto: PA hacia el norte)`}
                    value={state.stageAzimuthDeg ?? ''}
                    onChange={(e) => {
                      const v = parseFloat(e.target.value);
                      const azimuth = Number.isFinite(v) ? ((v % 360) + 360) % 360 : undefined;
                      onChange({
                        stageAzimuthDeg: azimuth,
                        ...(state.windFromBearingDeg !== undefined
                          ? { windDirection: meteorologicalToStageWindDirection(state.windFromBearingDeg, azimuth ?? DEFAULT_STAGE_AZIMUTH_DEG) }
                          : {})
                      });
                    }}
                  />
                  <p className="text-[10px] text-slate-500 mt-2">
                    Rumbo geográfico hacia el que apunta el PA (escenario → público). Necesario para convertir el viento
                    de "Detectar Clima" (que llega como "viene del norte") a la dirección relativa al escenario.
                  </p>
                </ControlCard>
            </div>

            {/* Psychoacoustic Haas Control */}
            <div className="p-6 bg-slate-900/50 border border-white/5 rounded-2xl backdrop-blur-md">
               <div className="flex items-center justify-between mb-4 border-b border-white/5 pb-2">
                    <div className="flex items-center gap-3 text-slate-300 font-bold uppercase tracking-widest text-xs">
                        <Ear size={14} className="text-cyan-400"/> Offset Psicoacústico (Efecto Haas)
                    </div>
                    <HelpTrigger topic="ENV_HAAS" onOpen={onOpenHelp} />
               </div>
               <div className="grid grid-cols-1 md:grid-cols-2 gap-8 items-center">
                  <div className="text-sm text-slate-500">
                     Añade tiempo extra a las torres para que el cerebro localice el sonido en el Main PA (Precedencia).
                     <span className="block text-cyan-500 mt-1 text-[10px]">Recomendado: 10-15ms para festivales.</span>
                  </div>
                  <div className="space-y-2">
                     <div className="flex justify-between text-xs text-slate-400">
                        <span>0ms (Matemático)</span>
                        <span className="text-cyan-400 font-bold">{state.precedenceMs} ms</span>
                        <span>30ms (Eco)</span>
                     </div>
                     <input 
                        type="range" 
                        min="0" max="30" step="0.5"
                        value={state.precedenceMs}
                        onChange={(e) => onChange({ precedenceMs: parseFloat(e.target.value) })}
                        className="w-full h-2 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-cyan-500"
                     />
                  </div>
               </div>
            </div>

            {/* Drift Prediction Toggle */}
            <div className="p-6 bg-indigo-500/10 border border-indigo-500/20 rounded-2xl backdrop-blur-md">
               <div className="flex items-center justify-between mb-4 border-b border-white/5 pb-2">
                  <div className="flex items-center gap-3 text-indigo-300 font-bold uppercase tracking-widest text-xs">
                     <Moon size={14} /> Predicción para el Show (Drift Térmico)
                  </div>
                  <HelpTrigger topic="ENV_DRIFT" onOpen={onOpenHelp} />
               </div>
               <div className="grid grid-cols-1 md:grid-cols-2 gap-8 items-center">
                  <div className="text-sm text-slate-400">
                    Ajuste la temperatura esperada durante el show para calcular el desplazamiento temporal (drift) de los delays.
                  </div>
                  <ControlCard label="Temp. Noche / Show (°C)" icon={<Clock size={14} className="text-indigo-400" />}>
                    <StyledInput
                      type="number"
                      step="0.5"
                      value={state.showtimeTemperature}
                      onChange={(e) => onChange({ showtimeTemperature: parseFloat(e.target.value) })}
                      className="!bg-indigo-500/5 !border-indigo-500/30 focus:!bg-indigo-500/10 focus:!shadow-[0_0_20px_rgba(99,102,241,0.1)]"
                    />
                  </ControlCard>

                  {/* HOURLY FORECAST DROPDOWN (Visible if data fetched) */}
                  {forecast && (
                      <div className="md:col-span-2 border-t border-indigo-500/20 pt-4 mt-2">
                          <label className="flex items-center gap-2 text-[10px] uppercase tracking-widest font-bold text-indigo-300 mb-2">
                              <CalendarClock size={14} /> ¿A qué hora es el Headliner? (Auto-Set)
                          </label>
                          <select
                              onChange={(e) => {
                                  const idx = parseInt(e.target.value);
                                  if (!isNaN(idx) && forecast.temps[idx] !== undefined) {
                                      onChange({ showtimeTemperature: forecast.temps[idx] });
                                  }
                              }}
                              className="w-full bg-indigo-500/20 border border-indigo-500/30 text-indigo-100 text-xs rounded-xl px-4 py-3 outline-none hover:bg-indigo-500/30 cursor-pointer"
                          >
                              <option value="" className="bg-slate-900 text-slate-200">Seleccionar hora del show...</option>
                              {forecast.times.map((t, i) => {
                                  const date = new Date(t);
                                  const now = new Date();
                                  // Show only future times or recent past, limit to next 24-48h
                                  if (i > 48) return null; 
                                  return (
                                      <option key={t} value={i} className="bg-slate-900 text-slate-200">
                                          {date.toLocaleTimeString([], {hour: '2-digit', minute:'2-digit', weekday: 'short'})} - {forecast.temps[i]}°C (Pronóstico)
                                      </option>
                                  )
                              })}
                          </select>
                      </div>
                  )}
               </div>
            </div>
          </div>
        )}
        
        {activeTab === Tab.VENUE && (
           <div className="space-y-8">
             <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
               <ControlCard label="Tipo de Recinto" icon={<MapPin size={14} className="text-slate-400" />}>
                <select
                  value={state.venueType}
                  onChange={(e) => onChange({ venueType: e.target.value as any })}
                  className="w-full bg-black/20 border border-white/10 text-slate-200 text-sm rounded-xl px-4 py-3.5 outline-none transition-all focus:border-cyan-500/50 focus:bg-slate-900/60 hover:bg-black/30"
                >
                  <option value="outdoor">Outdoor Open Air</option>
                  <option value="indoor">Indoor / Cerrado</option>
                  <option value="semi-outdoor">Carpa / Cubierto</option>
                </select>
              </ControlCard>
              <ControlCard label="Superficie Suelo" icon={<MapPin size={14} className="text-slate-400" />}>
                <select
                  value={state.groundType}
                  onChange={(e) => onChange({ groundType: e.target.value as any })}
                  className="w-full bg-black/20 border border-white/10 text-slate-200 text-sm rounded-xl px-4 py-3.5 outline-none transition-all focus:border-cyan-500/50 focus:bg-slate-900/60 hover:bg-black/30"
                >
                  <option value="grass">Césped</option>
                  <option value="grass-compacted">Césped compactado (festival)</option>
                  <option value="concrete">Concreto / Asfalto</option>
                  <option value="crowd">Público (Absorbente)</option>
                  <option value="sand">Arena</option>
                </select>
              </ControlCard>
              <ControlCard label="Ruido de Fondo (dB(A)) · STI" icon={<Volume2 size={14} className="text-slate-400" />}>
                <StyledInput
                  type="number"
                  step="1"
                  min="0"
                  max="130"
                  placeholder={`Por defecto ${DEFAULT_BACKGROUND_NOISE_DBA[state.venueType]} dB(A) (supuesto)`}
                  value={state.backgroundNoiseDbA ?? ''}
                  onChange={(e) => {
                    const v = parseFloat(e.target.value);
                    onChange({ backgroundNoiseDbA: Number.isFinite(v) ? v : undefined });
                  }}
                />
                <p className="text-[10px] text-slate-500 mt-2">
                  Ruido en la zona de público para el STI (IEC 60268-16). Vacío = {DEFAULT_BACKGROUND_NOISE_DBA[state.venueType]} dB(A),
                  un supuesto de sala/ambiente tranquilo; con público conversando suele ser 60–75 dB(A).
                </p>
              </ControlCard>
             </div>

             {/* Occupancy Control Section */}
             <div className="p-6 bg-cyan-500/10 border border-cyan-500/20 rounded-2xl backdrop-blur-md">
               <div className="flex items-center justify-between mb-4 border-b border-cyan-500/20 pb-2">
                  <div className="flex items-center gap-3 text-cyan-300 font-bold uppercase tracking-widest text-xs">
                     <Users size={14} /> Control de Ocupación y Público
                  </div>
               </div>

               <div className="grid grid-cols-1 md:grid-cols-2 gap-8 mb-6">
                 <ControlCard label="Asistentes Esperados (opcional)" icon={<Users size={14} className="text-cyan-400" />}>
                   <StyledInput
                     type="number"
                     step="100"
                     min="0"
                     placeholder="Auto-calculado si vacío"
                     value={state.expectedAttendees || ''}
                     onChange={(e) => onChange({ expectedAttendees: e.target.value ? parseInt(e.target.value) : undefined })}
                     className="!bg-cyan-500/5 !border-cyan-500/30 focus:!bg-cyan-500/10"
                   />
                   <p className="text-[10px] text-cyan-400 mt-2">
                     Deja vacío para cálculo automático basado en área y densidad
                   </p>
                 </ControlCard>

                 <ControlCard label="Densidad Calculada" icon={<Info size={14} className="text-slate-500" />}>
                   <div className="w-full bg-slate-900/40 border border-white/5 text-slate-400 text-sm rounded-xl px-4 py-3.5">
                     {state.expectedAttendees
                       ? `${state.expectedAttendees} pax (definido por usuario)`
                       : 'Auto (ver resultados)'}
                   </div>
                   <p className="text-[10px] text-slate-500 mt-2">
                     La capacidad acústica se calcula en la sección de resultados
                   </p>
                 </ControlCard>
               </div>

               {/* Occupancy Slider */}
               <div className="space-y-4">
                  <div className="flex justify-between items-center">
                    <label className="text-[10px] uppercase tracking-widest font-bold text-cyan-300 flex items-center gap-2">
                      <Volume2 size={14}/> Ocupación del Recinto (% Llenura)
                    </label>
                    <span className="text-2xl font-bold text-cyan-400">{state.venueOccupancy || 0}%</span>
                  </div>

                  <input
                    type="range"
                    min="0"
                    max="100"
                    step="5"
                    value={state.venueOccupancy || 0}
                    onChange={(e) => onChange({ venueOccupancy: parseFloat(e.target.value) })}
                    className="w-full h-3 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-cyan-500"
                  />

                  <div className="grid grid-cols-5 gap-2 text-[9px] text-slate-500 text-center">
                    <div>0%<br/><span className="text-slate-600">Vacío</span></div>
                    <div>25%<br/><span className="text-slate-600">Soundcheck</span></div>
                    <div>50%<br/><span className="text-slate-600">Parcial</span></div>
                    <div>75%<br/><span className="text-slate-600">Lleno</span></div>
                    <div>100%<br/><span className="text-slate-600">Sold Out</span></div>
                  </div>

                  {/* Impact Info Card */}
                  <div className="bg-black/30 border border-cyan-500/10 rounded-xl p-4 mt-4">
                    <div className="text-xs text-cyan-300 font-bold uppercase mb-2">Impacto Acústico:</div>
                    <div className="space-y-1 text-xs text-slate-400">
                      <div className="flex justify-between">
                        <span>• Incremento de temperatura:</span>
                        <span className="text-orange-400 font-mono">
                          {state.venueType === 'outdoor'
                            ? `+${((state.venueOccupancy || 0) / 100 * 5 * 0.2).toFixed(1)}°C`
                            : state.venueType === 'semi-outdoor'
                            ? `+${((state.venueOccupancy || 0) / 100 * 5 * 0.5).toFixed(1)}°C`
                            : `+${((state.venueOccupancy || 0) / 100 * 5 * 1.0).toFixed(1)}°C`
                          }
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span>• Incremento de humedad:</span>
                        <span className="text-blue-400 font-mono">
                          {state.venueType === 'outdoor'
                            ? `+${((state.venueOccupancy || 0) / 100 * 100 * 0.02).toFixed(1)}%`
                            : state.venueType === 'semi-outdoor'
                            ? `+${((state.venueOccupancy || 0) / 100 * 100 * 0.10).toFixed(1)}%`
                            : `+${((state.venueOccupancy || 0) / 100 * 100 * 0.15).toFixed(1)}%`
                          }
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span>• Absorción HF adicional @ 4kHz:</span>
                        <span className="text-purple-400 font-mono">
                          +{((state.venueOccupancy || 0) / 100 * 0.12).toFixed(2)} dB/100m
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span>• Reducción de coherencia espacial:</span>
                        <span className="text-red-400 font-mono">
                          -{((state.venueOccupancy || 0) / 100 * 30).toFixed(0)}%
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="bg-slate-900/40 border border-white/5 rounded-xl p-3 mt-3">
                    <p className="text-[10px] text-slate-400 leading-relaxed">
                      <strong className="text-slate-300">Nota:</strong> La ocupación afecta la temperatura, humedad y absorción atmosférica.
                      Un recinto lleno (100%) puede tener hasta +5°C más temperatura en indoor, afectando significativamente
                      la velocidad del sonido y la absorción de altas frecuencias.
                    </p>
                  </div>
               </div>
             </div>
           </div>
        )}
        
        {state.humidity < 30 && (
          <div className="mt-8 p-5 bg-orange-500/5 border border-orange-500/20 rounded-2xl text-orange-200 text-xs flex items-start gap-4 backdrop-blur-md shadow-[0_0_20px_rgba(249,115,22,0.1)]">
            <div className="bg-orange-500/10 p-2 rounded-lg"><AlertTriangle size={18} className="text-orange-400"/></div>
            <div>
              <strong className="block mb-1 text-orange-100 uppercase tracking-widest font-bold">Advertencia Crítica</strong>
              La humedad baja ({state.humidity}%) causará una pérdida masiva de HF. Considere usar torres de relevo más cercanas.
            </div>
          </div>
        )}
      </div>
    </div>
  );
};