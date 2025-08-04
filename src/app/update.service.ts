import { Injectable, NgZone } from '@angular/core';
import { SwUpdate, VersionReadyEvent } from '@angular/service-worker';
import { Platform } from '@ionic/angular';
import { ToastController, AlertController } from '@ionic/angular';
import { BehaviorSubject, Observable, Subject, timer } from 'rxjs';
import { filter, takeUntil, switchMap, tap } from 'rxjs/operators';
import { Router } from '@angular/router';
import { LoadingController } from '@ionic/angular/standalone';


@Injectable({
  providedIn: 'root'
})

export class UpdateService {

  private readonly CHECK_INTERVAL = 60 * 60 * 1000; // 1 hour
  private readonly UPDATE_PENDING_KEY = 'app_update_pending';
  private readonly UPDATE_IN_PROGRESS_KEY = 'update_in_progress';
  private readonly CLEANUP_NEEDED_KEY = 'post_update_cleanup_needed';
  private readonly RETURN_PATH_KEY = 'update_return_path';
  private readonly LOADING_MESSAGES = {
    PREPARING: 'Preparing to update your app...',
    DOWNLOADING: 'Downloading new version...',
    INSTALLING: 'Installing update...',
    FINALIZING: 'Finalizing update...',
    LOGGING_OUT: 'Securely logging out...',
    RELOADING: 'Reloading app with new version...'
  };

  updateAvailable = new BehaviorSubject<boolean>(false);
  private updateAttempts = new BehaviorSubject<number>(0);
  private updateStatus = new BehaviorSubject<'none' | 'checking' | 'available' | 'installing' | 'error'>('none');
  private updateProgress = new BehaviorSubject<number>(0);
  private destroy$ = new Subject<void>();
  private isPromptShowing = false;
  private loadingOverlay: HTMLIonLoadingElement | null = null;

  private readonly BASIC_KEYS = [
    'alertSeen',
    'alertStates',
    'surveyDontShowAgain',
  ];

  private readonly SYSTEM_UPDATE_KEYS = [
    'app_update_pending',
    'update_in_progress',
    'post_update_cleanup_needed',
    'update_return_path'
  ];

  constructor(
    private _swUpdate: SwUpdate,
    // private _platform: Platform,
    private _toastCtrl: ToastController,
    private _alertCtrl: AlertController,
    private _ngZone: NgZone,
    private _router: Router,
    private _loadingCtrl: LoadingController,
  ) { }

  initialize(): void {
    if (!this._swUpdate.isEnabled) {
      console.warn('Service Worker is not enabled');
      return;
    }
    //console.log('Update service initialized');

    this.handleInterruptedUpdate();

    // Check for updates on init - but only once
    this.checkForUpdate().then(() => {
      //console.log('Initial update check completed');

      timer(this.CHECK_INTERVAL, this.CHECK_INTERVAL)
        .pipe(
          takeUntil(this.destroy$),
          //tap(() => console.log('Checking for updates...')),
          switchMap(() => this.checkForUpdate())
        )
        .subscribe({
          next: () => {
            //console.log('Update check completed, status:', this.updateStatus.value);
            //console.log('Update available:', this.updateAvailable.value);
          },
          error: (err) => console.error('Update check failed:', err)
        });
    });

    // Handle version updates with more logging
    this._swUpdate.versionUpdates
      .pipe(
        takeUntil(this.destroy$),
        //tap(evt => console.log('Version update event:', evt)),
        filter((evt): evt is VersionReadyEvent => evt.type === 'VERSION_READY')
      )
      .subscribe({
        next: (evt) => {
          // console.log('New version detected:', evt.latestVersion, 'Current:', evt.currentVersion);
          this.updateAvailable.next(true);
          this.updateStatus.next('available');
          if (!this.isPromptShowing) {
            this.promptUpdate();
          }
        },
        error: (err) => {
          console.error('Version update error:', err);
          this.updateStatus.next('error');
        }
      });

    // Add activation state check
    if (navigator.serviceWorker) {
      navigator.serviceWorker.ready.then(registration => {
        if (registration.waiting) {
          // console.log('Waiting service worker detected');
          this.updateAvailable.next(true);
          this.updateStatus.next('available');
        }
      });
    }

    this._swUpdate.unrecoverable
      .pipe(takeUntil(this.destroy$))
      .subscribe({
        next: (event) => {
          console.error('Unrecoverable error:', event.reason);
          this.updateStatus.next('error');
          this.notifyUnrecoverableState();
        }
      });

    this.checkPendingUpdate();
  }

  private async handleInterruptedUpdate(): Promise<void> {
    const updateInProgress = localStorage.getItem(this.UPDATE_IN_PROGRESS_KEY);
    if (updateInProgress === 'true') {
      // Clean up from interrupted update
      await this.performCleanup();
      localStorage.removeItem(this.UPDATE_IN_PROGRESS_KEY);
      window.location.href = '/intro';
    }
  }

  async debugServiceWorker() {
    // console.log('Debug Info:');
    // console.log('SW Enabled:', this._swUpdate.isEnabled);
    // console.log('Current Status:', this.updateStatus.value);
    // console.log('Update Available:', this.updateAvailable.value);
    // console.log('Is Prompt Showing:', this.isPromptShowing);

    if (navigator.serviceWorker) {
      const registration = await navigator.serviceWorker.getRegistration();
      // console.log('SW Registration:', registration);
      // console.log('SW State:', registration?.active?.state);
      // console.log('SW Installing:', registration?.installing);
      // console.log('SW Waiting:', registration?.waiting);
    }

    try {
      const updateCheck = await this._swUpdate.checkForUpdate();
      // console.log('Manual update check result:', updateCheck);
    } catch (err) {
      console.error('Manual update check failed:', err);
    }
  }

  async checkForUpdate(): Promise<boolean> {
    if (!this._swUpdate.isEnabled) {
      this.updateStatus.next('none');
      return false;
    }

    try {
      this.updateStatus.next('checking');
      console.log('Checking for updates...');

      const updateFound = await this._swUpdate.checkForUpdate();
      console.log('Update check completed:', updateFound);

      if (updateFound) {
        localStorage.setItem('updateAvailable', 'true');
        this.updateStatus.next('available');
        this.updateAvailable.next(true);
      } else {
        // Important: Always ensure status changes from 'checking' to 'none'
        this.updateStatus.next('none');
        this.updateAvailable.next(false);
      }

      return updateFound;
    } catch (err) {
      console.error('Error checking for updates:', err);
      // Still update the status on error
      this.updateStatus.next('error');
      return false;
    }
  }


  private async promptUpdate(): Promise<void> {
    if (this.isPromptShowing) return;

    this.isPromptShowing = true;

    try {
      const alert = await this._alertCtrl.create({
        header: 'Update Available',
        message: 'A new version of the app is available. The update process requires a logout and app reload. Would you like to update now?',
        buttons: [
          {
            text: 'Later',
            role: 'cancel',
            handler: () => {
              localStorage.setItem('update_deferred', 'true');
              this.isPromptShowing = false;
            }
          },
          {
            text: 'Update Now',
            handler: () => {
              this.handleUpdateProcess();
              this.isPromptShowing = false;
            }
          }
        ],
        cssClass: 'update-alert',
        backdropDismiss: false
      });
      this.resetPromptFlag();
      await alert.present();
    } catch (error) {
      this.isPromptShowing = false; // Reset on error
    }
  }

  async handleUpdateProcess(): Promise<void> {
    this.isPromptShowing = false;
    sessionStorage.removeItem('pwa-hide-install');

    try {
      // Set update in progress flag
      localStorage.setItem(this.UPDATE_IN_PROGRESS_KEY, 'true');
      localStorage.setItem(this.RETURN_PATH_KEY, '/intro');

      // Create loading overlay
      this.loadingOverlay = await this._loadingCtrl.create({
        message: this.LOADING_MESSAGES.PREPARING,
        backdropDismiss: false,
        cssClass: 'update-loading-overlay',
        spinner: 'circular'
      });
      await this.loadingOverlay.present();

      // First activate the update
      await this.updateLoadingMessage(this.LOADING_MESSAGES.INSTALLING);
      const activated = await this._swUpdate.activateUpdate();
      if (!activated) {
        throw new Error('Update activation failed');
      }

      // Perform nuclear logout with update reason
      await this.updateLoadingMessage(this.LOADING_MESSAGES.LOGGING_OUT);


      // Set cleanup flag for post-reload
      localStorage.setItem(this.CLEANUP_NEEDED_KEY, 'true');

      // Update loading for finalization
      await this.updateLoadingMessage(this.LOADING_MESSAGES.FINALIZING);
      await this.loadingOverlay.dismiss();

      const finalAlert = await this._alertCtrl.create({
        header: 'Update Ready',
        message: 'The update has been installed successfully. The app needs to reload to complete the process.',
        buttons: [
          {
            text: 'Complete Update',
            handler: () => {
              this._ngZone.run(() => {
                localStorage.setItem(this.UPDATE_PENDING_KEY, 'true');
                this.performFinalReload();
              });
            }
          }
        ],
        backdropDismiss: false,
        cssClass: 'update-final-alert'
      });
      await finalAlert.present();

    } catch (error) {
      console.error('Update process failed:', error);
      localStorage.removeItem(this.UPDATE_IN_PROGRESS_KEY);
      await this.handleUpdateError();
    }
  }

  private async performCleanup(): Promise<void> {
    try {
      // Clear all caches
      const cacheNames = await caches.keys();
      await Promise.all(cacheNames.map(name => caches.delete(name)));

      // Unregister service workers
      const registrations = await navigator.serviceWorker.getRegistrations();
      await Promise.all(registrations.map(reg => reg.unregister()));

      // Create a set of all keys to preserve
      const keysToPreserve = new Set([
        ...this.BASIC_KEYS,
        ...this.SYSTEM_UPDATE_KEYS
      ]);

      // Clear storage except essential flags
      const allKeys = Object.keys(localStorage);
      for (const key of allKeys) {
        if (!keysToPreserve.has(key)) {
          localStorage.removeItem(key);
        }
      }

      // Clear only non-essential session storage
      const sessionKeys = Object.keys(sessionStorage);
      for (const key of sessionKeys) {
        if (!keysToPreserve.has(key)) {
          sessionStorage.removeItem(key);
        }
      }
    } catch (error) {
      console.error('Cleanup failed:', error);
    }
  }

  private async performFinalReload(): Promise<void> {
    try {
      const reloadingOverlay = await this._loadingCtrl.create({
        message: this.LOADING_MESSAGES.RELOADING,
        backdropDismiss: false,
        cssClass: 'update-reloading-overlay'
      });
      await reloadingOverlay.present();

      // Short delay to ensure overlay is visible
      await new Promise(resolve => setTimeout(resolve, 500));

      // Force reload to intro
      window.location.href = '/intro';
    } catch (error) {
      console.error('Final reload failed:', error);
      window.location.reload();
    }
  }

  private async updateLoadingMessage(message: string): Promise<void> {
    if (this.loadingOverlay) {
      this.loadingOverlay.message = message;
    }
  }

  private async handleUpdateError(): Promise<void> {
    if (this.loadingOverlay) {
      await this.loadingOverlay.dismiss();
    }

    const errorAlert = await this._alertCtrl.create({
      header: 'Update Error',
      message: 'We couldn\'t complete the update. Please check your connection and try again.',
      buttons: ['OK'],
      cssClass: 'update-error-alert'
    });

    await errorAlert.present();
    this.updateStatus.next('error');
  }

  private resetPromptFlag() {
    setTimeout(() => {
      this.isPromptShowing = false;
    }, 5000); // 5 seconds timeout
  }

  private checkPendingUpdate(): void {
    const pendingUpdate = localStorage.getItem(this.UPDATE_PENDING_KEY);

    if (pendingUpdate === 'true') {
      localStorage.removeItem(this.UPDATE_PENDING_KEY);

      // Show a single success toast after reload
      this._ngZone.run(async () => {
        // Small delay to ensure app is ready
        await new Promise(resolve => setTimeout(resolve, 500));

        const toast = await this._toastCtrl.create({
          message: 'App successfully updated',
          duration: 3000,
          position: 'bottom',
          cssClass: 'update-success-toast'
        });

        await toast.present();

        // Handle navigation
        this.handlePostUpdateNavigation();
      });
    }
  }

  private async handlePostUpdateNavigation(): Promise<void> {
    try {
      const returnPath = localStorage.getItem(this.RETURN_PATH_KEY);

      // Clear the return path and update flags
      localStorage.removeItem(this.RETURN_PATH_KEY);
      localStorage.removeItem(this.UPDATE_IN_PROGRESS_KEY);
      localStorage.removeItem(this.UPDATE_PENDING_KEY);

      // Add a small delay to ensure app initialization is complete
      await new Promise(resolve => setTimeout(resolve, 100));

      // Show success message
      const toast = await this._toastCtrl.create({
        message: 'App successfully updated. Please sign in to continue.',
        duration: 4000,
        position: 'bottom',
        cssClass: 'update-success-toast'
      });
      await toast.present();

      // Ensure we're on the intro page
      if (this._router.url !== '/idle') {
        await this._router.navigate(['/idle'], {
          replaceUrl: true
        });
      }
    } catch (error) {
      console.error('Post-update navigation failed:', error);
      window.location.reload();
    }
  }

  private reloadApp(): void {
    this._ngZone.run(() => {
      // Set a flag to indicate this is a post-update reload
      localStorage.setItem(this.UPDATE_PENDING_KEY, 'true');

      // if (this._platform.is('hybrid')) {
      //   (window as any).location.reload();
      // } else {
      //   window.location.reload();
      // }
    });
  }

  async activateUpdate(): Promise<boolean> {
    try {
      const activated = await this._swUpdate.activateUpdate();
      //console.log('Update activation result:', activated);
      if (activated) {
        this.updateAvailable.next(false);
        this.updateStatus.next('none'); // Changed to use valid status
        return true;
      }
      return false;
    } catch (err) {
      console.error('Error activating update:', err);
      this.updateStatus.next('error');
      return false;
    }
  }

  private async notifyUnrecoverableState(): Promise<void> {
    const alert = await this._alertCtrl.create({
      header: 'App Error',
      message: 'An unrecoverable error occurred. The app needs to be reloaded.',
      buttons: [
        {
          text: 'Reload',
          handler: () => this.reloadApp()
        }
      ],
      backdropDismiss: false
    });
    await alert.present();
  }

  getUpdateStatus$(): Observable<'none' | 'checking' | 'available' | 'installing' | 'error'> {
    return this.updateStatus.asObservable();
  }

  getUpdateAttempts$(): Observable<number> {
    return this.updateAttempts.asObservable();
  }

  destroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }
}