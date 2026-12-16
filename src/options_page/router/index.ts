import Options from '@@/components/Options.vue';
import { createRouter, createWebHashHistory } from 'vue-router';
import Sponsors from '@@/components/Sponsors.vue';
import ThirdParty from '@@/components/ThirdParty.vue';

export default createRouter({
  history: createWebHashHistory(),
  routes: [
    {
      path: '/',
      name: 'Options',
      component: Options
    },
    {
      path: '/history',
      name: 'History',
      component: () => import('@@/components/History.vue')
    },
    {
      path: '/third_party',
      name: 'ThirdParty',
      component: ThirdParty
    },
    {
      path: '/sponsors',
      name: 'Sponsors',
      component: Sponsors
    },
    {
      path: '/change_logs',
      name: 'ChangeLogs',
      component: () => import('@@/components/ChangeLogs.vue')
    },
    {
      path: '/diagnosis_messages',
      name: 'DiagnosisMessages',
      component: () => import('@@/components/DiagnosisMessages.vue')
    }
  ]
});
