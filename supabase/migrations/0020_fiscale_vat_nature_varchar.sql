-- vat_nature was char(4): "N1" is stored padded as "N1  " and ended up in the
-- FatturaPA XML as <Natura>N1  </Natura>, rejected by SdI with code 00200.
-- Casting char to varchar drops the trailing blanks of existing rows.
alter table fiscale.invoice_items
  alter column vat_nature type varchar(4) using rtrim(vat_nature),
  alter column vat_nature set default 'N2.2';
