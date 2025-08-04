import { Injectable } from '@angular/core';
import { BehaviorSubject } from 'rxjs';
import { UpdateService } from './update.service';
import { Platform } from '@ionic/angular';


@Injectable({
  providedIn: 'root'
})

export class PwaInstallerService {

  public deferredPrompt: any;
  private isInstallable = false;
  private readonly INSTALL_FLAG_KEY = 'pwa-hide-install';
  readonly canInstallState = new BehaviorSubject<boolean>(false);


  constructor(
    // public _platform: Platform,
    private _updateService: UpdateService
  ) {
    this.initInstallPrompt();
  }

  private initInstallPrompt(): void {
    this.updateCanInstallState(); // Initial check
    this.checkIfInstalled();
    window.addEventListener('beforeinstallprompt', (e: any) => {
      // console.log('beforeinstallprompt event fired');
      e.preventDefault();
      this.deferredPrompt = e;
      this.isInstallable = true;
      sessionStorage.removeItem('pwa-hide-install');
      this.updateCanInstallState();
    });

    window.addEventListener('appinstalled', () => {
      // console.log('PWA was installed');
      this.isInstallable = false;
      this.deferredPrompt = null;
      sessionStorage.setItem('pwa-hide-install', 'true');
      this.updateCanInstallState();
    });
  }

  private updateCanInstallState(): void {
    const isStandalone = window.matchMedia('(display-mode: standalone)').matches;
    const isHidden = sessionStorage.getItem('pwa-hide-install') === 'true';
    // const isBrowser = !this._platform.is('capacitor') && !this._platform.is('cordova');

    //  const canInstall = !isStandalone && !isHidden && this.isInstallable && isBrowser;

    // this.canInstallState.next(canInstall);
  }


  private checkIfInstalled(): void {
    // Check if running as standalone PWA
    if (window.matchMedia('(display-mode: standalone)').matches) {
      sessionStorage.setItem(this.INSTALL_FLAG_KEY, 'true');
      this.isInstallable = false;
    }
  }

  canInstall(): boolean {
    return this.canInstallState.value;
  }

  shouldShowButton(): boolean {
    return this._updateService.updateAvailable.value || this.canInstall();
  }

  async installOrUpdate(): Promise<boolean> {
    // If an update is available, handle that first
    if (this._updateService.updateAvailable) {
      await this._updateService.activateUpdate();
      return true;
    }

    // Otherwise, handle PWA installation
    if (!this.deferredPrompt) {
      // console.log('Installation not available');
      return false;
    }

    try {
      this.deferredPrompt.prompt();
      const choiceResult = await this.deferredPrompt.userChoice;

      if (choiceResult.outcome === 'accepted') {
        sessionStorage.setItem('pwa-hide-install', 'true');
      }

      this.deferredPrompt = null;
      this.isInstallable = false;
      return choiceResult.outcome === 'accepted';
    } catch (error) {
      console.error('Error during PWA installation:', error);
      return false;
    }
  }

  async installPwa(): Promise<boolean> {
    if (!this.deferredPrompt) {
      //console.log('Installation not available');
      return false;
    }

    try {
      // console.log('Showing install prompt');
      this.deferredPrompt.prompt();
      const choiceResult = await this.deferredPrompt.userChoice;
      //console.log('User choice:', choiceResult.outcome);

      if (choiceResult.outcome === 'accepted') {
        sessionStorage.setItem('pwa-hide-install', 'true');
      }

      this.deferredPrompt = null;
      this.isInstallable = false;
      return choiceResult.outcome === 'accepted';
    } catch (error) {
      console.error('Error during PWA installation:', error);
      return false;
    }
  }
}