import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import { createHash } from 'node:crypto'
import { execSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { lazyModuleRecoveryPlugin } from './scripts/lazyModuleRecoveryPlugin.js'
import { staticCornersTemplatePlugin, staticCornerPaintPlugin } from './scripts/staticCornersPlugin.js'
import { generateStaticCorners } from './scripts/generateStaticCorners.mjs'

generateStaticCorners()

const buildId = new Date().toISOString().replace(/[-:.TZ]/g, '').slice(0, 14)
const publicDataFiles = [
  'public/data/pjsk_events.json',
  'public/data/pjsk_prediction_order.json',
  'public/data/pjsk_cards.json',
  'public/data/pjsk_songs.json',
  'public/data/pjsk_characters.json',
  'public/data/pjsk_nuigurumi.json',
  'public/data/pjsk_wl_chapters.json',
  'public/data/pjsk_preview.json'
]
const codeReleaseNotes = [
  '修复了部分bug。',
  '优化了UI细节。'

]
const resourceReleaseNotes = ['更新资源']

const getCurrentCommitChangedFiles = () => {
  try {
    return execSync('git diff-tree --root --no-commit-id --name-only -r -m HEAD', {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore']
    })
      .split(/\r?\n/)
      .map((file) => file.trim().replace(/\\/g, '/'))
      .filter(Boolean)
  } catch {
    return []
  }
}

const getCurrentCommitSubject = () => {
  try {
    return execSync('git log -1 --pretty=%s', {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore']
    }).trim()
  } catch {
    return ''
  }
}

const NON_RESOURCE_JSON_FILES = new Set([
  'package.json',
  'package-lock.json',
  'tsconfig.json',
  'tsconfig.app.json',
  'tsconfig.node.json'
])

const isJsonResourceOnlyBuild = (files) => (
  files.length > 0
  && files.every((file) => file.endsWith('.json'))
  && files.every((file) => !NON_RESOURCE_JSON_FILES.has(file) && !file.startsWith('.'))
)

const changedFiles = getCurrentCommitChangedFiles()
const commitSubject = getCurrentCommitSubject()
const updateKind = isJsonResourceOnlyBuild(changedFiles) || commitSubject === 'chore: sync external game data'
  ? 'resource'
  : 'code'
const releaseNotes = updateKind === 'resource' ? resourceReleaseNotes : codeReleaseNotes
const publicDataVersion = (() => {
  try {
    const hash = createHash('sha256')
    publicDataFiles.forEach((file) => {
      hash.update(file)
      hash.update('\0')
      if (existsSync(file)) hash.update(readFileSync(file))
      hash.update('\0')
    })
    return hash.digest('hex').slice(0, 16)
  } catch {
    return buildId
  }
})()

const versionManifestPlugin = () => ({
  name: 'pjsk-version-manifest',
  apply: 'build',
  generateBundle() {
    this.emitFile({
      type: 'asset',
      fileName: 'version.json',
      source: JSON.stringify({ buildId, publicDataVersion, generatedAt: new Date().toISOString(), updateKind, releaseNotes }, null, 2)
    })
  }
})

// https://vite.dev/config/
export default defineConfig({
  plugins: [staticCornersTemplatePlugin(), vue(), versionManifestPlugin(), lazyModuleRecoveryPlugin()],
  css: { postcss: { plugins: [staticCornerPaintPlugin()] } },
  // The app has one HTML entry. Local archives can contain whole copies of it.
  optimizeDeps: { entries: ['index.html'] },
  server: {
    watch: { ignored: ['**/.codex/**', '**/.worktrees/**'] }
  },
  define: {
    __APP_BUILD_ID__: JSON.stringify(buildId),
    __APP_RELEASE_NOTES__: JSON.stringify(releaseNotes),
    __APP_UPDATE_KIND__: JSON.stringify(updateKind),
    __PUBLIC_DATA_VERSION__: JSON.stringify(publicDataVersion)
  }
})
