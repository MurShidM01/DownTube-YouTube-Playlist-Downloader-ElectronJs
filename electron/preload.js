const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('downTube', {
	getDefaultOutputDir: () => ipcRenderer.invoke('get-default-output-dir'),
	chooseOutputDir: () => ipcRenderer.invoke('choose-output-dir'),
	chooseCookiesFile: () => ipcRenderer.invoke('choose-cookies-file'),
	startDownload: (args) => ipcRenderer.invoke('start-download', args),
	probeFormats: (url) => ipcRenderer.invoke('probe-formats', url),
	fetchInfo: (url) => ipcRenderer.invoke('fetch-info', url),
	cancel: (id) => ipcRenderer.invoke('cancel-download', id),
	pauseDownload: (id) => ipcRenderer.invoke('pause-download', id),
	resumeDownload: (id) => ipcRenderer.invoke('resume-download', id),
	getActiveDownloads: () => ipcRenderer.invoke('get-active-downloads'),
	getActiveConversions: () => ipcRenderer.invoke('get-active-conversions'),
	getHistory: () => ipcRenderer.invoke('get-history'),
	clearHistory: () => ipcRenderer.invoke('clear-history'),
	showItemInFolder: (path) => ipcRenderer.invoke('show-item-in-folder', path),
	openPath: (path) => ipcRenderer.invoke('open-path', path),
	getSettings: () => ipcRenderer.invoke('get-settings'),
	getAppMode: () => ipcRenderer.invoke('get-app-mode'),
	saveSettings: (s) => ipcRenderer.invoke('save-settings', s),
	getAppInfo: () => ipcRenderer.invoke('get-app-info'),
	chooseVideoFiles: () => ipcRenderer.invoke('choose-video-files'),
	startConversion: (args) => ipcRenderer.invoke('start-conversion', args),
	windowClose: () => ipcRenderer.invoke('window-close'),
	windowMinimize: () => ipcRenderer.invoke('window-minimize'),
	windowMaximizeToggle: () => ipcRenderer.invoke('window-maximize-toggle'),
	// Update-related functions
	checkForUpdates: (options) => ipcRenderer.invoke('check-for-updates', options),
	showUpdateDialog: (updateInfo) => ipcRenderer.invoke('show-update-dialog', updateInfo),
	getUpdatePreferences: () => ipcRenderer.invoke('get-update-preferences'),
	onUpdateAvailable: (listener) => {
		const handler = (_e, payload) => listener(payload);
		ipcRenderer.on('update-available', handler);
		return () => ipcRenderer.removeListener('update-available', handler);
	},
	// Proxy
	testProxy: (cfg) => ipcRenderer.invoke('test-proxy', cfg),
	// Dependency management functions
	checkDependencies: () => ipcRenderer.invoke('check-dependencies'),
	downloadDependencies: () => ipcRenderer.invoke('download-dependencies'),
	getDependencyPaths: () => ipcRenderer.invoke('get-dependency-paths'),
	// Each listener returns a cleanup function so the caller can unsubscribe.
	// Uses ipcRenderer.on + removeListener (not removeAllListeners) so multiple
	// callers can coexist on the same channel without conflicts.
	onDependencyProgress: (listener) => {
		const handler = (_e, payload) => listener(payload);
		ipcRenderer.on('dependency-download-progress', handler);
		return () => ipcRenderer.removeListener('dependency-download-progress', handler);
	},
	onDependencyComplete: (listener) => {
		const handler = (_e, payload) => listener(payload);
		ipcRenderer.on('dependency-download-complete', handler);
		return () => ipcRenderer.removeListener('dependency-download-complete', handler);
	},
	onProgress: (listener) => {
		const handler = (_e, payload) => listener(payload);
		ipcRenderer.on('download-progress', handler);
		return () => ipcRenderer.removeListener('download-progress', handler);
	},
	onPaused: (listener) => {
		const handler = (_e, payload) => listener(payload);
		ipcRenderer.on('download-paused', handler);
		return () => ipcRenderer.removeListener('download-paused', handler);
	},
	onResumed: (listener) => {
		const handler = (_e, payload) => listener(payload);
		ipcRenderer.on('download-resumed', handler);
		return () => ipcRenderer.removeListener('download-resumed', handler);
	},
	onItemComplete: (listener) => {
		const handler = (_e, payload) => listener(payload);
		ipcRenderer.on('download-item-complete', handler);
		return () => ipcRenderer.removeListener('download-item-complete', handler);
	},
	onDone: (listener) => {
		const handler = (_e, payload) => listener(payload);
		ipcRenderer.on('download-complete', handler);
		return () => ipcRenderer.removeListener('download-complete', handler);
	},
	onError: (listener) => {
		const handler = (_e, payload) => listener(payload);
		ipcRenderer.on('download-error', handler);
		return () => ipcRenderer.removeListener('download-error', handler);
	},
	onConvertProgress: (listener) => {
		const handler = (_e, payload) => listener(payload);
		ipcRenderer.on('convert-progress', handler);
		return () => ipcRenderer.removeListener('convert-progress', handler);
	},
	onConvertComplete: (listener) => {
		const handler = (_e, payload) => listener(payload);
		ipcRenderer.on('convert-complete', handler);
		return () => ipcRenderer.removeListener('convert-complete', handler);
	},
	onConvertError: (listener) => {
		const handler = (_e, payload) => listener(payload);
		ipcRenderer.on('convert-error', handler);
		return () => ipcRenderer.removeListener('convert-error', handler);
	},
	onAppMode: (listener) => {
		const handler = (_e, payload) => listener(payload);
		ipcRenderer.on('app-mode', handler);
		return () => ipcRenderer.removeListener('app-mode', handler);
	},
	onDeepLink: (listener) => {
		const handler = (_e, payload) => listener(payload);
		ipcRenderer.on('deep-link', handler);
		return () => ipcRenderer.removeListener('deep-link', handler);
	},
	// Re-trigger internet check after proxy config changes
	retryConnection: () => ipcRenderer.send('retry-connection'),

	// Network monitoring — same pattern, returns cleanup function
	onNetworkChange: (cb) => {
		const offHandler = () => cb('offline');
		const onHandler = () => cb('online');
		ipcRenderer.on('network-offline', offHandler);
		ipcRenderer.on('network-online', onHandler);
		return () => {
			ipcRenderer.removeListener('network-offline', offHandler);
			ipcRenderer.removeListener('network-online', onHandler);
		};
	},
	getNetworkStatus: () => ipcRenderer.invoke('get-network-status'),
	resumeAllDownloads: () => ipcRenderer.invoke('resume-all-downloads'),
	pauseAllDownloads: () => ipcRenderer.invoke('pause-all-downloads')
});
