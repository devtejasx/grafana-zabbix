import { DataSourceWithBackend } from '@grafana/runtime';
import { ZabbixDatasource } from '../datasource';
import { ZabbixAPIError } from '../zabbix/connectors/zabbix_api/zabbixAPIConnector';
import { datasourceSrvMock, templateSrvMock } from '../../test-setup/mocks';

jest.mock(
  '@grafana/runtime',
  () => ({
    ...jest.requireActual('@grafana/runtime'),
    getBackendSrv: jest.fn(),
    getTemplateSrv: () => ({ replace: (value: string) => value }),
  }),
  { virtual: true }
);

const instanceSettings: any = { jsonData: {}, url: '', id: 1, uid: 'zabbix' };

describe('ZabbixDatasource.testDatasource', () => {
  let ds: ZabbixDatasource;
  let backendTest: jest.SpyInstance;

  beforeEach(() => {
    // The constructor asks Zabbix for its version
    jest.spyOn(DataSourceWithBackend.prototype, 'postResource').mockResolvedValue({ result: '' });
    // @ts-ignore the other specs pass these mocks as well
    ds = new ZabbixDatasource(instanceSettings, templateSrvMock, datasourceSrvMock);
    backendTest = jest
      .spyOn(DataSourceWithBackend.prototype, 'testDatasource')
      .mockResolvedValue({ status: 'success', message: 'Zabbix API version 7.0.16' });
    ds.zabbix.testDataSource = jest.fn().mockResolvedValue(undefined);
  });

  afterEach(() => jest.restoreAllMocks());

  it('returns the version of Zabbix, and the DB connector if there is one', async () => {
    await expect(ds.testDatasource()).resolves.toMatchObject({
      status: 'success',
      message: 'Zabbix API version 7.0.16',
    });

    ds.zabbix.testDataSource = jest.fn().mockResolvedValue({ dsType: 'mysql', dsName: 'zabbix-db' });
    await expect(ds.testDatasource()).resolves.toMatchObject({
      message: 'Zabbix API version 7.0.16, DB connector type: mysql, DB connector name: zabbix-db',
    });
  });

  it('says that Zabbix works when only the DB connector fails', async () => {
    ds.zabbix.testDataSource = jest
      .fn()
      .mockRejectedValue({ data: { message: "SQL connection error: Table 'trends_uint' doesn't exist" } });

    await expect(ds.testDatasource()).rejects.toMatchObject({
      status: 'error',
      message:
        "Zabbix API version 7.0.16, but the DB connector failed: SQL connection error: Table 'trends_uint' doesn't exist",
    });
  });

  it('does not test the DB connector when Zabbix fails', async () => {
    backendTest.mockRejectedValue({ data: { message: 'Login failed' } });

    await expect(ds.testDatasource()).rejects.toMatchObject({ status: 'error', message: 'Login failed' });
    expect(ds.zabbix.testDataSource).not.toHaveBeenCalled();
  });

  it.each([
    [new ZabbixAPIError({ message: 'Not authorized', data: '' } as any), /Not authorized/],
    ['a plain message', /^a plain message$/],
    [new Error('fetch failed'), /^Could not connect to given url$/],
  ])('reports the error %s', async (error, message) => {
    backendTest.mockRejectedValue(error);

    await expect(ds.testDatasource()).rejects.toMatchObject({ message: expect.stringMatching(message) });
  });
});
