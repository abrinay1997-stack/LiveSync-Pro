import React, { createContext, useContext } from 'react';
import type { PlanFeatures, PlanId } from '../../types';
import { featuresFor, type UpgradeReason } from '../../lib/plan';

export interface PlanContextValue {
  plan: PlanId;
  features: PlanFeatures;
  /** Abre el paywall con el motivo indicado. */
  requireUpgrade: (reason: UpgradeReason) => void;
}

/**
 * Sin proveedor (componentes usados fuera de la app, tests) se comporta como un plan de pago:
 * los límites del cliente son un empujón comercial; lo que cuesta dinero lo protege el servidor.
 */
const DEFAULT_VALUE: PlanContextValue = {
  plan: 'core',
  features: featuresFor({ has_access: true }),
  requireUpgrade: () => {},
};

const PlanContext = createContext<PlanContextValue>(DEFAULT_VALUE);

export const PlanProvider: React.FC<{ value: PlanContextValue; children: React.ReactNode }> = ({ value, children }) => (
  <PlanContext.Provider value={value}>{children}</PlanContext.Provider>
);

export const usePlan = (): PlanContextValue => useContext(PlanContext);
