/* Banks and wallets used in Pakistan. IDs were looked up on Google Play on 26 December 2026.
 * An app missing here still works: Hisaab asks once whether it is the person's bank and remembers.
 * Apps of one bank share a name so that its app alert and its SMS are seen as one payment. */
(function (root) {
  'use strict';
  var APPS = {
    'com.techlogix.mobilinkcustomer': 'jazzcash', 'pk.com.telenor.phoenix': 'easypaisa', 'com.nayapay.app': 'nayapay', 'com.sadapay.app': 'sadapay',
    'com.base.bankalfalah': 'alfalah', 'com.hbl.android.hblmobilebanking': 'hbl', 'com.fmfb.firstwallet': 'hblmfb', 'invo8.meezan.mb': 'meezan',
    'app.com.brd': 'ubl', 'com.mcb.mcblive': 'mcb', 'com.mcbislamicbank.digital': 'mcbislamic', 'com.ofss.digx.mobile.android.allied': 'abl',
    'com.askari': 'askari', 'com.alhabib.digitalapp': 'bahl', 'com.avanza.ambitwizfbl': 'faysal', 'com.avanza.ambitwizhmb': 'habibmetro',
    'com.scb.pk.bmw': 'scb', 'com.bopdigital.mobile': 'bop', 'com.paysys.nbpdigital': 'nbp', 'com.p3.soneridigital': 'soneri', 'com.JSBL.bank': 'js',
    'com.wallet.zindigi': 'zindigi', 'com.silkbank.silkbankretail': 'silk', 'com.avanza.ambitwizdib': 'dib', 'com.bi.digitalbanking': 'bankislami',
    'com.wallet.bankislami': 'bankislami', 'com.albaraka.pk.digitalapp': 'albaraka', 'com.mobile.samba': 'samba', 'com.temenos.bok': 'bok',
    'com.avanza.sindhbanklimited': 'sindh', 'pk.upaisa.com': 'upaisa', 'com.mobilinkbank': 'mobilinkbank', 'com.mashreq.pakistan': 'mashreq',
    'com.raqamidigital.cbt': 'raqami', 'com.finja.simsim': 'simsim', 'com.ubank.consumerdigital': 'ubank', 'com.avanza.digitalfwbl': 'fwbl',
    'com.ztbl.android': 'ztbl', 'com.avanza.ambitwizsummit': 'makramah'
  };
  // SMS sender names. Longer, more specific names come first.
  var SENDERS = [
    ['jazzcash', /^8558$|jazz ?cash/i], ['easypaisa', /^3737$|easy ?paisa/i], ['nayapay', /naya ?pay/i], ['sadapay', /sada ?pay/i], ['alfalah', /alfa/i],
    ['hblmfb', /hbl.?m(?:fb|icro)/i], ['hbl', /^hbl/i], ['meezan', /meezan/i], ['ubank', /^u.?bank/i], ['ubl', /^ubl/i], ['mcbislamic', /mcb.?i|mib/i], ['mcb', /^mcb/i],
    ['abl', /^(?:my)?abl|allied/i], ['askari', /askari|^akbl/i], ['bahl', /al.?habib|^bahl/i], ['faysal', /faysal|^fbl/i], ['habibmetro', /metro|^hmb/i],
    ['scb', /^sc(?:b|bpl)?$|stan.*chart/i], ['bop', /^bop/i], ['nbp', /^nbp/i], ['soneri', /soneri/i], ['zindigi', /zindigi/i], ['js', /^js/i], ['silk', /silk/i],
    ['dib', /^dib|dubai/i], ['bankislami', /islami\b|^bipl/i], ['albaraka', /baraka/i], ['samba', /samba/i], ['bok', /^bok|khyber/i], ['sindh', /sindh/i],
    ['upaisa', /u.?paisa/i], ['mobilinkbank', /^mmbl|mobilink/i], ['mashreq', /mashreq/i], ['raqami', /raqami/i], ['simsim', /sim ?sim/i], ['fwbl', /^fwbl/i], ['ztbl', /^ztbl/i], ['makramah', /makramah|^bml/i]
  ];
  var NAMES = {
    jazzcash: 'JazzCash', easypaisa: 'Easypaisa', nayapay: 'NayaPay', sadapay: 'SadaPay', alfalah: 'Bank Alfalah', hbl: 'HBL', hblmfb: 'HBL Microfinance', meezan: 'Meezan Bank',
    ubl: 'UBL', mcb: 'MCB', mcbislamic: 'MCB Islamic', abl: 'Allied Bank', askari: 'Askari Bank', bahl: 'Bank AL Habib', faysal: 'Faysal Bank', habibmetro: 'HabibMetro',
    scb: 'Standard Chartered', bop: 'Bank of Punjab', nbp: 'NBP', soneri: 'Soneri Bank', js: 'JS Bank', zindigi: 'Zindigi', silk: 'Silkbank', dib: 'Dubai Islamic', bankislami: 'BankIslami',
    albaraka: 'Al Baraka', samba: 'Samba Bank', bok: 'Bank of Khyber', sindh: 'Sindh Bank', upaisa: 'UPaisa', mobilinkbank: 'Mobilink Bank', mashreq: 'Mashreq', raqami: 'Raqami',
    simsim: 'SimSim', ubank: 'U Bank', fwbl: 'First Women Bank', ztbl: 'ZTBL', makramah: 'Bank Makramah', otherbank: 'Other bank'
  };
  var api = { NAMES: NAMES, APPS: APPS, SENDERS: SENDERS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Banks = api;
})(this);
