import { Component, AfterViewInit } from '@angular/core';
import '@khmyznikov/pwa-install';
import { Share } from '@capacitor/share';
import { CommonModule } from '@angular/common';
import { CUSTOM_ELEMENTS_SCHEMA } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { PwaInstallerService } from './pwa-installer.service';
import { ToastController } from '@ionic/angular';

@Component({
  selector: 'app-root',
  templateUrl: './app.component.html',
  styleUrls: ['./app.component.scss'],
  standalone: true,
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  imports: [
    CommonModule,
    FormsModule
  ]

})

export class AppComponent implements AfterViewInit {
  url: string = '';
  pwaInstallElement: any;

  constructor(
    public _pwaInstaller: PwaInstallerService,
    private _toastController: ToastController
  ) {
  }

  async ngOnInit() {



  }

  ngAfterViewInit() {
    this.pwaInstallElement = document.querySelector('pwa-install');
    if (this.pwaInstallElement) {
      this.pwaInstallElement.hidden = false;
    }
  }

  async shareToWhatsApp() {
    if (!this.url) {
      alert('Please enter a URL to share');
      return;
    }

    try {
      await Share.share({
        title: 'Share URL',
        text: 'Check out this link!',
        url: this.url,
        dialogTitle: 'Share with WhatsApp'
      });
    } catch (error) {
      console.error('Error sharing:', error);
      alert('Failed to share the URL. Please try again.');
    }
  }

  async installApp() {
    try {
      if (this._pwaInstaller.canInstall()) {
        const installed = await this._pwaInstaller.installPwa();

        if (installed) {
          this.showToast('✅ App successfully installed!', 'success');
        } else {
          this.showToast('ℹ️ Installation was cancelled. You can install it later.', 'warning');
        }
      } else {
        const reasons = [
          `Install prompt available: ${this._pwaInstaller.deferredPrompt !== null}`,
          `Already installed: ${sessionStorage.getItem('pwa-hide-install') === 'true'}`,
        ];
        this.showToast(`⚠️ App cannot be installed right now. ${reasons.join(' | ')}`, 'danger');
      }
    } catch (error: unknown) {
      console.error('Error during PWA installation:', error);
      this.showToast('❌ An error occurred during installation.', 'danger');
    }
  }

  private async showToast(message: string, color: 'success' | 'warning' | 'danger') {
    const toast = await this._toastController.create({
      message,
      duration: 3000,
      color,
      position: 'bottom',
    });
    await toast.present();
  }
}