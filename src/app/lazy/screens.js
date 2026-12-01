// File: src/app/lazy/screens.js
//
// Screens that are not needed to open the app. Each is its own download, so
// the first screen appears sooner. The rest are fetched in the background
// once the app is up (preloadScreens), so later taps are instant and still
// work if the signal drops.
//
// Home, Water Tests and sign-in are NOT here: they are what people see first.
// A new screen added here must also be shown inside ScreenBoundary.
import { lazyScreen } from '../../lib/lazyScreen.js'

export const PlanPage = lazyScreen(() => import('../../components/PlanPage.jsx'))
export const ShedPage = lazyScreen(() => import('../../components/ShedPage.jsx'))
export const ShopPage = lazyScreen(() => import('../../components/ShopPage.jsx'))
export const CostsPage = lazyScreen(() => import('../../components/CostsPage.jsx'))
export const ProblemFixer = lazyScreen(() => import('../../components/ProblemFixer.jsx'))
export const AskMate = lazyScreen(() => import('../../components/AskMate.jsx'))
export const ChemistryLogPage = lazyScreen(() => import('../pages/ChemistryLogPage.jsx'), 'ChemistryLogPage')
export const EquipmentPage = lazyScreen(() => import('../pages/EquipmentPage.jsx'), 'EquipmentPage')
export const SetupPage = lazyScreen(() => import('../pages/SetupPage.jsx'), 'SetupPage')
export const SeasonalTipsPage = lazyScreen(() => import('../pages/SeasonalTipsPage.jsx'), 'SeasonalTipsPage')

// Pop-up screens.
export const WaterTestScanner = lazyScreen(() => import('../../components/WaterTestScanner.jsx'))
export const VoiceTestEntry = lazyScreen(() => import('../../components/VoiceTestEntry.jsx'))
export const GuestOnboarding = lazyScreen(() => import('../../components/GuestOnboarding.jsx'))
export const AppTour = lazyScreen(() => import('../../components/AppTour.jsx'))
export const NavEditor = lazyScreen(() => import('../../components/NavEditor.jsx'))

const testEditorFile = () => import('../../components/TestEditor.jsx')
export const TestEditor = lazyScreen(testEditorFile)
export const PrintoutViewer = lazyScreen(testEditorFile, 'PrintoutViewer')

const shopImportFile = () => import('../../components/ImportShopCsv.jsx')
export const ImportShopCsv = lazyScreen(shopImportFile)
export const AddPastChoice = lazyScreen(shopImportFile, 'AddPastChoice')

const ALL_SCREENS = [
  PlanPage, ShedPage, ShopPage, CostsPage, ProblemFixer, AskMate,
  ChemistryLogPage, EquipmentPage, SetupPage, SeasonalTipsPage,
  WaterTestScanner, VoiceTestEntry, GuestOnboarding, AppTour, NavEditor,
  TestEditor, PrintoutViewer, ImportShopCsv, AddPastChoice,
]

// A download that fails here is tried again when the screen is opened.
export function preloadScreens() {
  return Promise.allSettled(ALL_SCREENS.map((screen) => screen.preload()))
}
