import type {LocalCompanyRegistration} from '@/domain/local-company'
import type {FiscalOptions,FiscalRequest,FiscalEnvironment,FiscalConnection} from '@/domain/fiscal'
import { createContext, useContext } from 'react'
import type { Command } from '@/domain/commands'
import type { RecycleApproval } from '@/domain/auth'
import type { State, Session } from '@/domain/types'
import type {InvoiceDeliveryVersion,StatementDeliveryInput,StatementDeliveryResult,StatementDeliveryStatus} from '@/domain/statement-delivery'
import type {Marketplace,MarketplaceSync} from '@/domain/ecommerce'
import type {RecycleEntryDetails} from '@/domain/recycle-bin'
export interface CompanyChoice {id:string;label:string}
export interface ActiveSession {id:string;userId:string;name:string;username:string;role:string;terminal:string;created:string|null;lastSeen:string|null;expires:string;current:boolean}
export interface StoreValue {
  registerCompany:(input:LocalCompanyRegistration)=>Promise<void>;
  registrationEnabled:boolean; onboardingPending:boolean;
  companies:CompanyChoice[]; companyId:string; selectCompany:(id:string)=>boolean;
  data: State; currentData:()=>State; session: Session | null; branch: string; setBranch: (id: string)=>void;
  error: string; notice: string; notify: (message: string)=>void;
  transact: (path: string, action: string, detail: string, command: Command, onDocumentSaved?:(id:string,delivery?:StatementDeliveryResult[])=>void,recycleApproval?:RecycleApproval)=>Promise<boolean>;
  login: (username: string, password: string, remember: boolean,terminalName?:string)=>Promise<boolean>;
  activeSessions:()=>Promise<ActiveSession[]>;
  logout: ()=>Promise<boolean>;
  restore: (next: unknown)=>Promise<boolean>;
  previewTaxCertificate:(input:import('@/domain/tax-certificates').TaxCertificateInput)=>Promise<import('@/domain/tax-certificates').TaxCertificatePreview>;
  previewVatSales:(input:import('@/domain/vat-sales').VatSalesInput)=>Promise<import('@/domain/vat-sales').VatSalesPreview>;
  previewFiscal:(id:string,options:FiscalOptions,environment?:FiscalEnvironment)=>Promise<FiscalRequest>; operateFiscal:(id:string,options:FiscalOptions,action:'autorizar'|'consultar',reviewRevision?:number,environment?:FiscalEnvironment)=>Promise<boolean>; fiscalConnection:()=>Promise<FiscalConnection>;
  mode:'local'|'server'; ready:boolean; busy:boolean; revision:number; reload:()=>Promise<void>; exportBackup:()=>Promise<State>; recoveries:()=>Promise<{id:number;revision:number;created:string;name:string;documents:number}[]>; recoveryCopy:(id:number)=>Promise<State>; localCopy:()=>unknown;
  cloudBackup:(()=>Promise<void>)|null;
  statementDeliveryStatus:()=>Promise<StatementDeliveryStatus>;
  sendStatement:(input:StatementDeliveryInput)=>Promise<StatementDeliveryResult>;
  saveLocalInvoice:((id:string,version:InvoiceDeliveryVersion)=>Promise<{filename:string}>)|null;
  marketplaceStatus:()=>Promise<Partial<Record<Marketplace,MarketplaceSync>>>;
  syncMarketplaces:()=>Promise<Partial<Record<Marketplace,MarketplaceSync>>>;
  readRecycleEntry:(id:string)=>Promise<RecycleEntryDetails>;
}
export const Context = createContext<StoreValue | null>(null)
export function useStore() { const value=useContext(Context); if(!value) throw new Error('Falta el proveedor SICA.'); return value }
