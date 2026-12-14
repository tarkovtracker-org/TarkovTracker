import { mountSuspended } from '@nuxt/test-utils/runtime';
import { flushPromises } from '@vue/test-utils';
import { expect, it, vi } from 'vitest';
import ErrorPage from '@/error.vue';
it('only reports copied error details after a successful write', async ({ onTestFinished }) => {
  const write = vi
    .spyOn(navigator.clipboard, 'writeText')
    .mockRejectedValueOnce(new Error('denied'))
    .mockResolvedValue(undefined);
  onTestFinished(() => {
    write.mockRestore();
  });
  const page = await mountSuspended(ErrorPage, {
    global: { stubs: { UButton: { template: '<button><slot /></button>' } } },
    props: { error: createError({ statusCode: 500, message: 'Test failure' }) },
  });
  await page.get('[icon="i-mdi-bug-outline"]').trigger('click');
  const button = page.get('[icon="i-mdi-content-copy"]');
  const idle = button.text();
  await button.trigger('click');
  await flushPromises();
  expect(button.text()).toBe(idle);
  await button.trigger('click');
  await flushPromises();
  expect(write).toHaveBeenLastCalledWith(page.get('code').text());
  expect(button.text()).not.toBe(idle);
  page.unmount();
});
