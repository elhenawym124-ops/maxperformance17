const { getSharedPrismaClient } = require('./sharedDatabase');
const { t } = require('./i18n');
const getPrisma = () => getSharedPrismaClient();

class CompetitorService {
  static async list(companyId, { page = 1, limit = 20, isActive, search, status } = {}) {
    const where = { companyId };
    if (isActive !== undefined) where.isActive = isActive === 'true';
    if (search) where.name = { contains: search, mode: 'insensitive' };
    if (status) where.status = status;

    const skip = (parseInt(page) - 1) * parseInt(limit);
    const take = parseInt(limit);

    const [data, total] = await Promise.all([
      getPrisma().competitor.findMany({
        where,
        include: {
          socialProfiles: { select: { id: true, platform: true, profileUrl: true } },
          _count: { select: { products: true, ads: true, reports: true } },
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take,
      }),
      getPrisma().competitor.count({ where }),
    ]);

    const enrichedData = data.map((c) => ({
      ...c,
      structuredPricing: c.metadata && typeof c.metadata === 'object' && c.metadata.structuredPricing
        ? c.metadata.structuredPricing
        : {
            price: c.monthlyPrice ? Number(c.monthlyPrice) : null,
            currency: 'EGP',
            cycle: 'monthly',
            monthlyPrice: c.monthlyPrice ? Number(c.monthlyPrice) : null,
            yearlyPrice: c.yearlyPrice ? Number(c.yearlyPrice) : null,
            notes: c.pricingNotes || '',
          },
    }));

    return {
      data: enrichedData,
      pagination: { page: parseInt(page), limit: parseInt(limit), total, totalPages: Math.ceil(total / parseInt(limit)) },
    };
  }

  static async getById(companyId, id) {
    const competitor = await getPrisma().competitor.findFirst({
      where: { id, companyId },
      include: {
        socialProfiles: { select: { id: true, platform: true, profileUrl: true } },
        products: {
          orderBy: { lastSeen: 'desc' },
          include: {
            priceHistory: { orderBy: { recordedAt: 'desc' }, take: 10 },
          },
        },
        ads: { orderBy: { lastSeen: 'desc' }, take: 20 },
        reports: { orderBy: { generatedAt: 'desc' }, take: 10 },
        activityImages: { orderBy: { sortOrder: 'asc' }, select: { imageUrl: true } },
        featureImages: { orderBy: { sortOrder: 'asc' }, select: { imageUrl: true } },
        mediaNotes: { orderBy: { createdAt: 'desc' }, select: { note: true } },
        comparisons: { orderBy: { sortOrder: 'asc' } },
        devIdeas: {
          orderBy: { sortOrder: 'asc' },
          include: { images: { orderBy: { sortOrder: 'asc' }, select: { imageUrl: true } } },
        },
        _count: { select: { products: true, ads: true, reports: true } },
      },
    });

    if (competitor) {
      competitor.structuredPricing = competitor.metadata && typeof competitor.metadata === 'object' && competitor.metadata.structuredPricing
        ? competitor.metadata.structuredPricing
        : {
            price: competitor.monthlyPrice ? Number(competitor.monthlyPrice) : null,
            currency: 'EGP',
            cycle: 'monthly',
            monthlyPrice: competitor.monthlyPrice ? Number(competitor.monthlyPrice) : null,
            yearlyPrice: competitor.yearlyPrice ? Number(competitor.yearlyPrice) : null,
            notes: competitor.pricingNotes || '',
          };
    }
    return competitor;
  }

  static async create(companyId, data) {
    const { name, url, platform, logo, description, notes, activityType, location, targetMarket, foundedYear, employeeCount, strengths, weaknesses, socialProfiles, status, founderName, founderLink, country, city, monthlyPrice, yearlyPrice, pricingNotes, trafficSource, activityImages, featureImages, mediaNotes, comparisons, devIdeas } = data;
    // Keep Arabic letters: stripping them left an empty slug, and the second Arabic-named competitor failed the unique index.
    const slug = data.slug || name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '');
    // Transaction to create competitor and related social profiles
    const createdCompetitor = await getSharedPrismaClient().$transaction(async (tx) => {
      const comp = await tx.competitor.create({
        data: {
          name,
          slug,
          url,
          platform: platform || 'manual',
          logo,
          description,
          notes,
          activityType,
          location,
          targetMarket,
          foundedYear: foundedYear ? parseInt(foundedYear) : undefined,
          employeeCount,
          strengths,
          weaknesses,
          status: status || 'NEW',
          companyId,
          founderName,
          founderLink,
          country,
          city,
          monthlyPrice: monthlyPrice ? parseFloat(monthlyPrice) : null,
          yearlyPrice: yearlyPrice ? parseFloat(yearlyPrice) : null,
          pricingNotes,
          trafficSource,
          metadata: {
            ...(data.metadata || {}),
            structuredPricing: {
              price: data.price !== undefined && data.price !== '' ? parseFloat(data.price) : (monthlyPrice ? parseFloat(monthlyPrice) : null),
              currency: data.currency || data.pricingCurrency || 'EGP',
              cycle: data.cycle || data.pricingCycle || 'monthly',
              monthlyPrice: monthlyPrice ? parseFloat(monthlyPrice) : null,
              yearlyPrice: yearlyPrice ? parseFloat(yearlyPrice) : null,
              notes: pricingNotes || '',
            },
          },
        },
      });

      if (socialProfiles && socialProfiles.length) {
        await Promise.all(
          socialProfiles.map((p) =>
            tx.competitorSocialProfile.create({
              data: {
                platform: p.platform,
                profileUrl: p.url,
                competitorId: comp.id,
                companyId,
              },
            })
          )
        );
      }

      if (activityImages && Array.isArray(activityImages) && activityImages.length) {
        await Promise.all(
          activityImages.map((url, i) =>
            tx.competitorActivityImage.create({
              data: { competitorId: comp.id, imageUrl: url, sortOrder: i },
            })
          )
        );
      }

      if (featureImages && Array.isArray(featureImages) && featureImages.length) {
        await Promise.all(
          featureImages.map((url, i) =>
            tx.competitorFeatureImage.create({
              data: { competitorId: comp.id, imageUrl: url, sortOrder: i },
            })
          )
        );
      }

      if (mediaNotes && Array.isArray(mediaNotes) && mediaNotes.length) {
        await Promise.all(
          mediaNotes.map((note) =>
            tx.competitorMediaNote.create({
              data: { competitorId: comp.id, note: typeof note === 'string' ? note : note.text || note.note || '' },
            })
          )
        );
      }

      if (comparisons && Array.isArray(comparisons) && comparisons.length) {
        await Promise.all(
          comparisons.map((c, i) =>
            tx.competitorComparison.create({
              data: {
                competitorId: comp.id,
                featureName: c.featureName || '',
                competitorDescription: c.competitorDescription || c.competitorDesc || null,
                ourDescription: c.ourDescription || c.ourDesc || null,
                easiestToUse: c.easiestToUse || c.easierToUse || null,
                stronger: c.stronger || null,
                notes: c.notes || null,
                sortOrder: i,
              },
            })
          )
        );
      }

      if (devIdeas && Array.isArray(devIdeas) && devIdeas.length) {
        await Promise.all(
          devIdeas.map((idea, i) =>
            tx.competitorDevIdea.create({
              data: {
                competitorId: comp.id,
                title: idea.title || '',
                description: idea.description || null,
                sortOrder: i,
                images: {
                  create: (idea.images || []).map((url, j) => ({
                    imageUrl: url,
                    sortOrder: j,
                  })),
                },
              },
            })
          )
        );
      }

      return tx.competitor.findUnique({
        where: { id: comp.id },
        include: { socialProfiles: true },
      });
    });
    return createdCompetitor;
  }

  static async update(companyId, id, data) {
    const existing = await getPrisma().competitor.findFirst({ where: { id, companyId } });
    if (!existing) return null;

    const competitor = await getSharedPrismaClient().$transaction(async (tx) => {
      const comp = await tx.competitor.update({
        where: { id },
        data: {
          name: data.name,
          url: data.url,
          platform: data.platform,
          logo: data.logo,
          description: data.description,
          notes: data.notes,
          activityType: data.activityType,
          location: data.location,
          targetMarket: data.targetMarket,
          foundedYear: data.foundedYear ? parseInt(data.foundedYear) : undefined,
          employeeCount: data.employeeCount,
          strengths: data.strengths,
          weaknesses: data.weaknesses,
          isActive: data.isActive,
          status: data.status,
          founderName: data.founderName,
          founderLink: data.founderLink,
          country: data.country,
          city: data.city,
          monthlyPrice: data.monthlyPrice !== undefined ? (data.monthlyPrice ? parseFloat(data.monthlyPrice) : null) : undefined,
          yearlyPrice: data.yearlyPrice !== undefined ? (data.yearlyPrice ? parseFloat(data.yearlyPrice) : null) : undefined,
          pricingNotes: data.pricingNotes !== undefined ? data.pricingNotes : undefined,
          trafficSource: data.trafficSource,
          metadata: {
            ...(existing.metadata && typeof existing.metadata === 'object' ? existing.metadata : {}),
            ...(data.metadata || {}),
            structuredPricing: {
              ...((existing.metadata && typeof existing.metadata === 'object' && existing.metadata.structuredPricing) || {}),
              price: data.price !== undefined && data.price !== ''
                ? parseFloat(data.price)
                : (data.monthlyPrice ? parseFloat(data.monthlyPrice) : (existing.metadata?.structuredPricing?.price ?? null)),
              currency: data.currency || data.pricingCurrency || existing.metadata?.structuredPricing?.currency || 'EGP',
              cycle: data.cycle || data.pricingCycle || existing.metadata?.structuredPricing?.cycle || 'monthly',
              monthlyPrice: data.monthlyPrice !== undefined
                ? (data.monthlyPrice ? parseFloat(data.monthlyPrice) : null)
                : (existing.metadata?.structuredPricing?.monthlyPrice ?? null),
              yearlyPrice: data.yearlyPrice !== undefined
                ? (data.yearlyPrice ? parseFloat(data.yearlyPrice) : null)
                : (existing.metadata?.structuredPricing?.yearlyPrice ?? null),
              notes: data.pricingNotes !== undefined
                ? data.pricingNotes
                : (existing.metadata?.structuredPricing?.notes ?? ''),
            },
          },
        },
      });

      if (data.socialProfiles && Array.isArray(data.socialProfiles)) {
        await tx.competitorSocialProfile.deleteMany({ where: { competitorId: id } });
        if (data.socialProfiles.length) {
          await Promise.all(
            data.socialProfiles.map((p) =>
              tx.competitorSocialProfile.create({
                data: {
                  platform: p.platform,
                  profileUrl: p.url,
                  competitorId: id,
                  companyId,
                },
              })
            )
          );
        }
      }

      // Media analysis data – delete & re-create for simplicity
      if (data.activityImages !== undefined) {
        await tx.competitorActivityImage.deleteMany({ where: { competitorId: id } });
        if (Array.isArray(data.activityImages) && data.activityImages.length) {
          await Promise.all(
            data.activityImages.map((url, i) =>
              tx.competitorActivityImage.create({
                data: { competitorId: id, imageUrl: url, sortOrder: i },
              })
            )
          );
        }
      }

      if (data.featureImages !== undefined) {
        await tx.competitorFeatureImage.deleteMany({ where: { competitorId: id } });
        if (Array.isArray(data.featureImages) && data.featureImages.length) {
          await Promise.all(
            data.featureImages.map((url, i) =>
              tx.competitorFeatureImage.create({
                data: { competitorId: id, imageUrl: url, sortOrder: i },
              })
            )
          );
        }
      }

      if (data.mediaNotes !== undefined) {
        await tx.competitorMediaNote.deleteMany({ where: { competitorId: id } });
        if (Array.isArray(data.mediaNotes) && data.mediaNotes.length) {
          await Promise.all(
            data.mediaNotes.map((note) =>
              tx.competitorMediaNote.create({
                data: { competitorId: id, note: typeof note === 'string' ? note : note.text || note.note || '' },
              })
            )
          );
        }
      }

      if (data.comparisons !== undefined) {
        await tx.competitorComparison.deleteMany({ where: { competitorId: id } });
        if (Array.isArray(data.comparisons) && data.comparisons.length) {
          await Promise.all(
            data.comparisons.map((c, i) =>
              tx.competitorComparison.create({
                data: {
                  competitorId: id,
                  featureName: c.featureName || '',
                  competitorDescription: c.competitorDescription || c.competitorDesc || null,
                  ourDescription: c.ourDescription || c.ourDesc || null,
                  easiestToUse: c.easiestToUse || c.easierToUse || null,
                  stronger: c.stronger || null,
                  notes: c.notes || null,
                  sortOrder: i,
                },
              })
            )
          );
        }
      }

      if (data.devIdeas !== undefined) {
        await tx.competitorDevIdea.deleteMany({ where: { competitorId: id } });
        if (Array.isArray(data.devIdeas) && data.devIdeas.length) {
          await Promise.all(
            data.devIdeas.map((idea, i) =>
              tx.competitorDevIdea.create({
                data: {
                  competitorId: id,
                  title: idea.title || '',
                  description: idea.description || null,
                  sortOrder: i,
                  images: {
                    create: (idea.images || []).map((url, j) => ({
                      imageUrl: url,
                      sortOrder: j,
                    })),
                  },
                },
              })
            )
          );
        }
      }

      return tx.competitor.findUnique({
        where: { id },
        include: { socialProfiles: true },
      });
    });
    return competitor;
  }

  static async remove(companyId, id) {
    const existing = await getPrisma().competitor.findFirst({ where: { id, companyId } });
    if (!existing) return false;
    await getPrisma().competitor.delete({ where: { id } });
    return true;
  }

  static async addProduct(companyId, competitorId, data) {
    const competitor = await getPrisma().competitor.findFirst({ where: { id: competitorId, companyId } });
    if (!competitor) return null;

    const product = await getPrisma().competitorProduct.create({
      data: {
        name: data.name,
        slug: data.slug,
        price: data.price,
        comparePrice: data.comparePrice,
        currency: data.currency || 'EGP',
        image: data.image,
        url: data.url,
        sku: data.sku,
        barcode: data.barcode,
        isAvailable: data.isAvailable !== false,
        category: data.category,
        description: data.description,
        metadata: data.metadata ? JSON.stringify(data.metadata) : undefined,
        competitorId,
      },
    });

    if (data.price) {
      await getPrisma().competitorPriceHistory.create({
        data: { price: data.price, currency: data.currency || 'EGP', productId: product.id },
      });
    }

    return product;
  }

  static async updateProductPrice(companyId, productId, price, currency = 'EGP', cycle) {
    const product = await getPrisma().competitorProduct.findFirst({
      where: { id: productId, competitor: { companyId } },
      include: { competitor: true },
    });
    if (!product) return null;

    const oldPrice = Number(product.price);
    const newPrice = Number(price);
    const priceChanged = oldPrice !== newPrice || (product.currency || 'EGP') !== (currency || 'EGP');

    const updated = await getPrisma().competitorProduct.update({
      where: { id: productId },
      data: {
        price,
        currency,
        lastSeen: new Date(),
        ...(cycle && { metadata: JSON.stringify({
          ...(typeof product.metadata === 'string' ? JSON.parse(product.metadata) : product.metadata),
          cycle,
        }) }),
      },
    });

    if (priceChanged) {
      await getPrisma().competitorPriceHistory.create({
        data: { price, currency, productId },
      });
    }

    // Record changelog entry + immediate merchant alert if price changed
    if (oldPrice !== newPrice && product.competitorId) {
      const diffAmount = newPrice - oldPrice;
      const diffPercent = oldPrice > 0 ? (((diffAmount) / oldPrice) * 100).toFixed(1) : '0';
      const sign = diffAmount > 0 ? '+' : '';
      const isPackage = product.category === 'باقة';
      const changeTitle = isPackage ? `تعديل سعر باقة: ${product.name}` : `تغير سعر منتج: ${product.name}`;
      const changeDesc = `تغير السعر من ${oldPrice} ${currency} إلى ${newPrice} ${currency} (${sign}${diffPercent}%)`;

      try {
        const changelogService = require('./competitorChangelogService');
        await changelogService.recordChange(companyId, product.competitorId, {
          type: isPackage ? 'PACKAGE_CHANGE' : 'PRICE_CHANGE',
          title: changeTitle,
          description: changeDesc,
          diff: {
            productId,
            productName: product.name,
            oldPrice,
            newPrice,
            currency,
            diffAmount,
            percentChange: `${sign}${diffPercent}%`,
          },
          severity: Math.abs(diffAmount) > 500 ? 'high' : 'medium',
        });
      } catch (err) {
        console.warn('[CHANGELOG] Failed to record price change:', err.message);
      }

      try {
        const prisma = getPrisma();
        if (prisma.notification && typeof prisma.notification.create === 'function') {
          await prisma.notification.create({
            data: {
              companyId,
              userId: null,
              type: 'COMPETITOR_PRICE_ALERT',
              title: product.competitor?.name ? `${changeTitle} (${product.competitor.name})` : changeTitle,
              message: changeDesc,
              data: {
                competitorId: product.competitorId,
                competitorName: product.competitor?.name || null,
                productId,
                productName: product.name,
                oldPrice,
                newPrice,
                currency,
                percentChange: `${sign}${diffPercent}%`,
              },
              isRead: false,
            },
          });
        }
      } catch (err) {
        console.warn('[NOTIFICATION] Failed to emit competitor price alert:', err.message);
      }

      // Realtime push + event-driven trigger dispatch (fire-and-forget)
      try {
        const agentRealtimeBus = require('./agentRealtimeBus');
        const agentSchedulesService = require('./agentSchedulesService');
        const summary = `${product.competitor?.name ? `${product.competitor.name}: ` : ''}${product.name} — ${changeDesc}`;
        agentRealtimeBus.emitCompetitorDiffDetected(companyId, {
          competitorId: product.competitorId,
          productId,
          productName: product.name,
          oldPrice,
          newPrice,
          percentChange: `${sign}${diffPercent}%`,
          summary,
        });
        void agentSchedulesService
          .dispatchEventTrigger(companyId, 'competitor.price_changed', {
            competitorName: product.competitor?.name || '',
            productName: product.name,
            oldPrice,
            newPrice,
            deltaPercent: Math.abs(Number(diffPercent)),
            summary,
          })
          .catch((e) => console.warn('[EVENT_TRIGGER] competitor.price_changed failed:', e.message));
      } catch (_) {}
    }

    return updated;
  }

  static async getPriceHistory(companyId, productId) {
    const product = await getPrisma().competitorProduct.findFirst({
      where: { id: productId, competitor: { companyId } },
    });
    if (!product) return null;

    return getPrisma().competitorPriceHistory.findMany({
      where: { productId },
      orderBy: { recordedAt: 'asc' },
    });
  }

  static async addAd(companyId, competitorId, data) {
    const competitor = await getPrisma().competitor.findFirst({ where: { id: competitorId, companyId } });
    if (!competitor) return null;

    const ad = await getPrisma().competitorAd.create({
      data: {
        platform: data.platform || 'facebook',
        adId: data.adId,
        creativeUrl: data.creativeUrl || null,
        copy: data.copy,
        headline: data.headline,
        cta: data.cta,
        destinationUrl: data.destinationUrl,
        status: data.status || 'active',
        metadata: data.metadata ? JSON.stringify(data.metadata) : undefined,
        competitorId,
      },
    });

    // Auto-download or generate creative image and store locally
    try {
      const creativeService = require('./competitorCreativeService');
      const creativeUrl = await creativeService.processAdCreative(ad, competitor.name);
      if (creativeUrl) {
        return await getPrisma().competitorAd.update({
          where: { id: ad.id },
          data: { creativeUrl },
        });
      }
    } catch (err) {
      console.warn('[CREATIVE] Processing failed:', err.message);
    }

    return ad;
  }

  static async syncCreatives(companyId, competitorId = null) {
    const where = competitorId ? { competitor: { companyId, id: competitorId } } : { competitor: { companyId } };
    const ads = await getPrisma().competitorAd.findMany({
      where,
      include: { competitor: { select: { name: true } } },
      take: 200,
    });

    const creativeService = require('./competitorCreativeService');
    const updatedAds = [];

    for (const ad of ads) {
      if (!ad.creativeUrl || ad.creativeUrl.startsWith('http')) {
        try {
          const compName = ad.competitor?.name || '';
          const localUrl = await creativeService.processAdCreative(ad, compName);
          const updated = await getPrisma().competitorAd.update({
            where: { id: ad.id },
            data: { creativeUrl: localUrl },
          });
          updatedAds.push(updated);
        } catch (e) {
          console.warn(`[CREATIVE] Sync failed for ad ${ad.id}:`, e.message);
        }
      }
    }

    return { totalChecked: ads.length, totalUpdated: updatedAds.length, ads: updatedAds };
  }

  static async listProducts(companyId, competitorId, { page = 1, limit = 20, isAvailable } = {}) {
    const where = { competitor: { companyId, id: competitorId } };
    if (isAvailable !== undefined) where.isAvailable = isAvailable === 'true';

    const skip = (parseInt(page) - 1) * parseInt(limit);
    const take = parseInt(limit);

    const [data, total] = await Promise.all([
      getPrisma().competitorProduct.findMany({
        where,
        orderBy: { lastSeen: 'desc' },
        skip,
        take,
      }),
      getPrisma().competitorProduct.count({ where }),
    ]);

    return {
      data,
      pagination: { page: parseInt(page), limit: parseInt(limit), total, totalPages: Math.ceil(total / parseInt(limit)) },
    };
  }

  static async listAds(companyId, competitorId, { page = 1, limit = 20, platform } = {}) {
    const where = { competitor: { companyId, id: competitorId } };
    if (platform) where.platform = platform;

    const skip = (parseInt(page) - 1) * parseInt(limit);
    const take = parseInt(limit);

    const [data, total] = await Promise.all([
      getPrisma().competitorAd.findMany({
        where,
        orderBy: { lastSeen: 'desc' },
        skip,
        take,
      }),
      getPrisma().competitorAd.count({ where }),
    ]);

    return {
      data,
      pagination: { page: parseInt(page), limit: parseInt(limit), total, totalPages: Math.ceil(total / parseInt(limit)) },
    };
  }

  static async getStatusCounts(companyId) {
    const statuses = ['NEW', 'FOLLOWING', 'COMPLETED'];
    const results = await Promise.all(
      statuses.map(status =>
        getPrisma().competitor.count({ where: { companyId, status } })
      )
    );
    const total = await getPrisma().competitor.count({ where: { companyId } });
    const counts = {};
    statuses.forEach((s, i) => { counts[s] = results[i]; });
    return { total, ...counts };
  }

  static async generateReport(companyId, competitorId, type = 'weekly') {
    const competitor = await getPrisma().competitor.findFirst({
      where: { id: competitorId, companyId },
      include: {
        products: {
          orderBy: { lastSeen: 'desc' },
          take: 100,
          include: {
            priceHistory: { orderBy: { recordedAt: 'desc' } },
          },
        },
        ads: { orderBy: { lastSeen: 'desc' }, take: 100 },
        features: { orderBy: { createdAt: 'desc' } },
        socialProfiles: { select: { id: true, platform: true, profileUrl: true, username: true, followersCount: true } },
      },
    });
    if (!competitor) return null;

    const periodStart = new Date();
    periodStart.setDate(periodStart.getDate() - 7);

    const products = competitor.products || [];
    const ads = competitor.ads || [];
    const features = competitor.features || [];
    const socialProfiles = competitor.socialProfiles || [];

    // Filter packages: products with category 'باقة'
    const packages = products.filter(p => p.category === 'باقة');

    // Ads segmentation
    const newAds = ads.filter(a => a.firstSeen >= periodStart || a.createdAt >= periodStart);
    const activeAds = ads.filter(a => a.status === 'active');
    const inactiveAds = ads.filter(a => a.status === 'inactive' || a.status === 'stopped');

    // Tech segmentation from metadata.tech
    const metaObj = (competitor.metadata && typeof competitor.metadata === 'object') ? competitor.metadata : {};
    const techList = Array.isArray(metaObj.tech) ? metaObj.tech : [];

    // Price changes from priceHistory
    const priceChanges = products
      .filter(p => p.priceHistory && p.priceHistory.length > 1)
      .map(p => ({
        productId: p.id,
        productName: p.name,
        currentPrice: p.price,
        currency: p.currency,
        history: p.priceHistory,
        changeCount: p.priceHistory.length - 1,
      }));

    // Arabic summary: «X إعلان (Y جديد) · P منتج (Z باقة) · W ميزة · تغيّر سعر N»
    const summary = `${ads.length} إعلان (${newAds.length} جديد) · ${products.length} منتج (${packages.length} باقة) · ${features.length} ميزة · تغيّر سعر ${priceChanges.length}`;

    const title = t('competitor.report_title', 'ar', {
      type: type === 'weekly' ? t('competitor.report_type_weekly') : t('competitor.report_type_full'),
      name: competitor.name,
    }) || `${type === 'weekly' ? 'تقرير أسبوعي' : 'تقرير شامل'} - ${competitor.name}`;

    const reportData = {
      sections: {
        ads: {
          total: ads.length,
          newCount: newAds.length,
          activeCount: activeAds.length,
          inactiveCount: inactiveAds.length,
          items: ads,
        },
        products: {
          total: products.length,
          packagesCount: packages.length,
          packages,
          items: products,
        },
        features: {
          total: features.length,
          items: features,
        },
        social: {
          total: socialProfiles.length,
          items: socialProfiles,
        },
        tech: {
          total: techList.length,
          items: techList,
          scannedAt: metaObj.tech_scanned || null,
        },
        priceChanges: {
          total: priceChanges.length,
          items: priceChanges,
        },
      },
      products,
      ads,
      features,
      social: socialProfiles,
      tech: techList,
      priceChanges,
    };

    const insights = {
      totalAds: ads.length,
      newAds: newAds.length,
      activeAds: activeAds.length,
      totalProducts: products.length,
      totalPackages: packages.length,
      totalFeatures: features.length,
      totalSocial: socialProfiles.length,
      priceChangesCount: priceChanges.length,
    };

    // Upsert by today's date: prevent duplicates on same day
    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);
    const endOfDay = new Date();
    endOfDay.setHours(23, 59, 59, 999);

    const existingToday = await getPrisma().competitorReport.findFirst({
      where: {
        competitorId,
        companyId,
        type,
        generatedAt: { gte: startOfDay, lte: endOfDay },
      },
    });

    let report;
    if (existingToday) {
      report = await getPrisma().competitorReport.update({
        where: { id: existingToday.id },
        data: {
          title,
          summary,
          insights: JSON.stringify(insights),
          data: JSON.stringify(reportData),
          periodStart,
          periodEnd: new Date(),
          generatedAt: new Date(),
        },
      });
    } else {
      report = await getPrisma().competitorReport.create({
        data: {
          type,
          title,
          summary,
          insights: JSON.stringify(insights),
          data: JSON.stringify(reportData),
          periodStart,
          periodEnd: new Date(),
          competitorId,
          companyId,
        },
      });
    }
    return report;
  }

  static async generateAllReports(companyId, type = 'weekly') {
    const competitors = await getPrisma().competitor.findMany({
      where: { companyId },
      select: { id: true, name: true },
    });
    const reports = [];
    for (const comp of competitors) {
      const rep = await this.generateReport(companyId, comp.id, type);
      if (rep) reports.push(rep);
    }
    return reports;
  }

  static async scanTech(companyId, competitorId) {
    const competitor = await getPrisma().competitor.findFirst({ where: { id: competitorId, companyId } });
    if (!competitor) return null;

    const existingMeta = (competitor.metadata && typeof competitor.metadata === 'object') ? competitor.metadata : {};
    const currentTech = Array.isArray(existingMeta.tech) ? existingMeta.tech : [];
    let detectedTech = [];

    let cleanUrl = '';
    if (competitor.url) {
      try {
        const intel = require('./competitorIntelConnectors');
        const unwrapped = intel.unwrapTrackingUrl(competitor.url) || competitor.url;
        const candidate = unwrapped.includes('://') ? unwrapped : `https://${unwrapped}`;
        const parsed = new URL(candidate);
        if (parsed.hostname && parsed.hostname.includes('.')) {
          ['fbclid', 'gclid', 'utm_source', 'utm_medium', 'utm_campaign', 'utm_id', 'utm_content', 'utm_term'].forEach((k) => {
            parsed.searchParams.delete(k);
          });
          cleanUrl = parsed.toString();
        }
      } catch {
        cleanUrl = '';
      }
    }

    if (cleanUrl) {
      try {
        const axios = require('axios');
        const res = await axios.get(cleanUrl, {
          timeout: 9000,
          maxRedirects: 5,
          maxContentLength: 500000,
          responseType: 'text',
          validateStatus: (s) => s >= 200 && s < 400,
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
            'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
            'Accept-Language': 'ar-EG,ar;q=0.9,en;q=0.8',
          },
        });
        const html = String(res.data || '').slice(0, 300000).toLowerCase();
        const headers = JSON.stringify(res.headers || {}).toLowerCase();

        const rules = [
          { name: 'Next.js', check: () => html.includes('__next') || html.includes('/_next/') },
          { name: 'React', check: () => html.includes('react') || html.includes('data-reactroot') },
          { name: 'Vue.js', check: () => html.includes('vue') || html.includes('__nuxt') },
          { name: 'Shopify', check: () => html.includes('cdn.shopify.com') || html.includes('shopify.theme') || headers.includes('x-shopify') },
          { name: 'WooCommerce', check: () => html.includes('woocommerce') || html.includes('wc-blocks') },
          { name: 'Salla', check: () => html.includes('salla.sa') || html.includes('cdn.salla') },
          { name: 'Zid', check: () => html.includes('zid.sa') || html.includes('cdn.zid') },
          { name: 'Easy Orders', check: () => html.includes('easy-orders') || html.includes('easyorders') },
          { name: 'Wuilt', check: () => html.includes('wuilt') },
          { name: 'ExpandCart', check: () => html.includes('expandcart') },
          { name: 'WordPress', check: () => html.includes('wp-content') },
          { name: 'Cloudflare', check: () => headers.includes('cloudflare') || headers.includes('cf-ray') },
          { name: 'TailwindCSS', check: () => html.includes('tailwind') },
          { name: 'Bootstrap', check: () => html.includes('bootstrap') },
          { name: 'Google Analytics', check: () => html.includes('google-analytics') || html.includes('gtag(') },
          { name: 'Google Tag Manager', check: () => html.includes('googletagmanager.com/gtm.js') },
          { name: 'Meta Pixel', check: () => html.includes('fbevents.js') || html.includes('fbq(') },
          { name: 'TikTok Pixel', check: () => html.includes('analytics.tiktok.com') || html.includes('ttq.load') },
          { name: 'Snapchat Pixel', check: () => html.includes('sc-static.net/scevent') || html.includes('snaptr(') },
          { name: 'WhatsApp Chat', check: () => html.includes('wa.me/') || html.includes('api.whatsapp.com') },
          { name: 'Paymob', check: () => html.includes('paymob') || html.includes('accept.paymob') },
          { name: 'Fawry', check: () => html.includes('fawry') },
          { name: 'InstaPay', check: () => html.includes('instapay') },
        ];

        for (const r of rules) {
          if (r.check()) detectedTech.push(r.name);
        }
      } catch {
        // fallback
      }
    }

    const finalTech = detectedTech.length > 0 ? detectedTech : (currentTech.length > 0 ? currentTech : ['Web Application', 'Responsive Layout']);
    const todayStr = new Date().toISOString().split('T')[0];

    const updatedMetadata = {
      ...existingMeta,
      tech: finalTech,
      tech_scanned: todayStr,
    };

    const updated = await getPrisma().competitor.update({
      where: { id: competitorId },
      data: { metadata: updatedMetadata },
    });

    return {
      tech: finalTech,
      tech_scanned: todayStr,
      competitor: updated,
    };
  }

  static async getCredentials(companyId, competitorId, user) {
    const competitor = await getPrisma().competitor.findFirst({
      where: { id: competitorId, companyId },
    });
    if (!competitor) return null;

    const meta = (competitor.metadata && typeof competitor.metadata === 'object') ? competitor.metadata : {};
    const creds = meta.credentials || null;

    if (!creds || !creds.encryptedPassword) {
      return {
        hasCredentials: false,
        username: creds?.username || null,
        notes: creds?.notes || null,
        lastUsedAt: creds?.lastUsedAt || null,
        auditLog: creds?.auditLog || [],
      };
    }

    // Append access audit entry
    const auditLog = Array.isArray(creds.auditLog) ? creds.auditLog : [];
    auditLog.push({
      action: 'ACCESS',
      userId: user?.id || 'unknown',
      userEmail: user?.email || 'unknown',
      timestamp: new Date().toISOString(),
    });

    await getPrisma().competitor.update({
      where: { id: competitorId },
      data: {
        metadata: {
          ...meta,
          credentials: {
            ...creds,
            auditLog: auditLog.slice(-50),
          },
        },
      },
    });

    // CRITICAL: NEVER return the password or encrypted string in GET
    return {
      hasCredentials: true,
      username: creds.username || null,
      notes: creds.notes || null,
      lastUsedAt: creds.lastUsedAt || null,
      updatedAt: creds.updatedAt || null,
      auditLog: auditLog.slice(-50),
    };
  }

  static async setCredentials(companyId, competitorId, data, user) {
    const competitor = await getPrisma().competitor.findFirst({
      where: { id: competitorId, companyId },
    });
    if (!competitor) return null;

    const encryptionService = require('./competitorEncryptionService');
    const encryptedPassword = data.password ? encryptionService.encryptField(data.password) : null;

    const meta = (competitor.metadata && typeof competitor.metadata === 'object') ? competitor.metadata : {};
    const existingCreds = meta.credentials || {};
    const auditLog = Array.isArray(existingCreds.auditLog) ? existingCreds.auditLog : [];

    auditLog.push({
      action: 'SET',
      userId: user?.id || 'unknown',
      userEmail: user?.email || 'unknown',
      timestamp: new Date().toISOString(),
    });

    const newCreds = {
      username: data.username || existingCreds.username || '',
      encryptedPassword: encryptedPassword || existingCreds.encryptedPassword || null,
      notes: data.notes !== undefined ? data.notes : (existingCreds.notes || ''),
      lastUsedAt: existingCreds.lastUsedAt || null,
      updatedAt: new Date().toISOString(),
      auditLog: auditLog.slice(-50),
    };

    await getPrisma().competitor.update({
      where: { id: competitorId },
      data: {
        metadata: {
          ...meta,
          credentials: newCreds,
        },
      },
    });

    return {
      success: true,
      hasCredentials: Boolean(newCreds.encryptedPassword),
      username: newCreds.username,
      notes: newCreds.notes,
      lastUsedAt: newCreds.lastUsedAt,
      updatedAt: newCreds.updatedAt,
      auditLog: newCreds.auditLog,
    };
  }

  static async deleteCredentials(companyId, competitorId, user) {
    const competitor = await getPrisma().competitor.findFirst({
      where: { id: competitorId, companyId },
    });
    if (!competitor) return false;

    const meta = (competitor.metadata && typeof competitor.metadata === 'object') ? competitor.metadata : {};
    const existingCreds = meta.credentials || {};
    const auditLog = Array.isArray(existingCreds.auditLog) ? existingCreds.auditLog : [];

    auditLog.push({
      action: 'DELETE',
      userId: user?.id || 'unknown',
      userEmail: user?.email || 'unknown',
      timestamp: new Date().toISOString(),
    });

    await getPrisma().competitor.update({
      where: { id: competitorId },
      data: {
        metadata: {
          ...meta,
          credentials: {
            hasCredentials: false,
            deletedAt: new Date().toISOString(),
            auditLog: auditLog.slice(-50),
          },
        },
      },
    });

    return true;
  }

  static async markCredentialsUsed(companyId, competitorId, user) {
    const competitor = await getPrisma().competitor.findFirst({
      where: { id: competitorId, companyId },
    });
    if (!competitor) return null;

    const meta = (competitor.metadata && typeof competitor.metadata === 'object') ? competitor.metadata : {};
    const creds = meta.credentials || {};
    if (!creds.encryptedPassword) return null;

    const nowIso = new Date().toISOString();
    const auditLog = Array.isArray(creds.auditLog) ? creds.auditLog : [];
    auditLog.push({
      action: 'USE',
      userId: user?.id || 'unknown',
      userEmail: user?.email || 'unknown',
      timestamp: nowIso,
    });

    await getPrisma().competitor.update({
      where: { id: competitorId },
      data: {
        metadata: {
          ...meta,
          credentials: {
            ...creds,
            lastUsedAt: nowIso,
            auditLog: auditLog.slice(-50),
          },
        },
      },
    });

    return {
      hasCredentials: true,
      lastUsedAt: nowIso,
    };
  }

  static async listReports(companyId, competitorId, { page = 1, limit = 10 } = {}) {
    const where = { competitorId, companyId };
    const skip = (parseInt(page) - 1) * parseInt(limit);
    const take = parseInt(limit);

    const [data, total] = await Promise.all([
      getPrisma().competitorReport.findMany({
        where,
        orderBy: { generatedAt: 'desc' },
        skip,
        take,
      }),
      getPrisma().competitorReport.count({ where }),
    ]);

    return {
      data,
      pagination: { page: parseInt(page), limit: parseInt(limit), total, totalPages: Math.ceil(total / parseInt(limit)) },
    };
  }

  static async exportCompetitorData(companyId, competitorId, { reportId, format = 'csv' } = {}) {
    const competitor = await getPrisma().competitor.findFirst({
      where: { id: competitorId, companyId },
    });
    if (!competitor) return null;

    let report = null;
    if (reportId) {
      report = await getPrisma().competitorReport.findFirst({
        where: { id: reportId, competitorId, companyId },
      });
    } else {
      report = await getPrisma().competitorReport.findFirst({
        where: { competitorId, companyId },
        orderBy: { createdAt: 'desc' },
      });
    }

    const [ads, products, features] = await Promise.all([
      getPrisma().competitorAd.findMany({
        where: { competitorId },
        orderBy: { createdAt: 'desc' },
      }),
      getPrisma().competitorProduct.findMany({
        where: { competitorId },
        orderBy: { createdAt: 'desc' },
      }),
      getPrisma().competitorFeature.findMany({
        where: { competitorId },
        orderBy: { createdAt: 'desc' },
      }),
    ]);

    const exportService = require('./competitorExportService');
    const safeFormat = String(format).toLowerCase() === 'pdf' ? 'pdf' : 'csv';

    if (safeFormat === 'pdf') {
      const buffer = await exportService.generatePdf({
        competitor,
        report,
        ads,
        products,
        features,
      });
      const safeName = competitor.name ? competitor.name.replace(/[^a-zA-Z0-9_\u0600-\u06FF]/g, '_') : 'competitor';
      return {
        buffer,
        format: 'pdf',
        mimeType: 'application/pdf',
        filename: `competitor-${safeName}-${new Date().toISOString().slice(0, 10)}.pdf`,
      };
    }

    const csvContent = exportService.generateCsv({
      competitor,
      report,
      ads,
      products,
      features,
    });
    const safeName = competitor.name ? competitor.name.replace(/[^a-zA-Z0-9_\u0600-\u06FF]/g, '_') : 'competitor';
    return {
      content: csvContent,
      format: 'csv',
      mimeType: 'text/csv; charset=utf-8',
      filename: `competitor-${safeName}-${new Date().toISOString().slice(0, 10)}.csv`,
    };
  }
}

module.exports = CompetitorService;
